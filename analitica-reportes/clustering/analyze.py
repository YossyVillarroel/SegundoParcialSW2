"""Anonymous closed-visit clustering. JSON events on stdin; aggregates on stdout."""
import json
import math
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
import numpy as np
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler
from threadpoolctl import threadpool_limits

SEED = 20261112
ZONE = ZoneInfo('America/La_Paz')
MIN_VISITS = 12
MAX_MINUTES = 24 * 60
DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

def stamp(value):
    if not isinstance(value,str): raise ValueError('Missing timestamp')
    parsed=datetime.fromisoformat(value.replace('Z','+00:00'))
    if parsed.tzinfo is None: raise ValueError('Timezone required')
    return parsed.astimezone(timezone.utc)

def closed_visits(events):
    grouped=defaultdict(list)
    ids=defaultdict(list)
    discarded=Counter()
    for event in events:
        if not isinstance(event,dict) or not all(isinstance(event.get(k),str) and event[k] for k in ['eventId','visitaId','tipo','fecha']):
            discarded['eventos_invalidos']+=1; continue
        ids[event['eventId']].append(event)
    conflicted=set()
    for copies in ids.values():
        unique={(e['visitaId'],e['tipo'],e['fecha']) for e in copies}
        if len(unique)>1:
            conflicted.update(e['visitaId'] for e in copies)
        else:
            # Re-delivery of the SAME immutable event has no second effect.
            discarded['reentregas_ignoradas']+=len(copies)-1
            grouped[copies[0]['visitaId']].append(copies[0])
    visits=[]
    for visit_id in sorted(set(grouped)|conflicted):
        rows=grouped.get(visit_id,[])
        entries=[e for e in rows if e['tipo']=='IngresoConfirmado']
        exits=[e for e in rows if e['tipo']=='EgresoConfirmado']
        if visit_id in conflicted or len(entries)>1 or len(exits)>1:
            discarded['visitas_duplicadas']+=1; continue
        if any(e['tipo'] not in ('IngresoConfirmado','EgresoConfirmado') for e in rows):
            discarded['visitas_invalidas']+=1; continue
        if not entries or not exits:
            discarded['visitas_abiertas_o_incompletas']+=1; continue
        try:
            entry,exit=stamp(entries[0]['fecha']),stamp(exits[0]['fecha'])
            duration=(exit-entry).total_seconds()/60
            if not 0 < duration <= MAX_MINUTES: raise ValueError('Invalid duration')
        except (ValueError,TypeError,OverflowError):
            discarded['duraciones_invalidas']+=1; continue
        local=entry.astimezone(ZONE)
        visits.append({'day':local.weekday(),'hour':local.hour+local.minute/60+local.second/3600,'minutes':duration})
    return visits,dict(sorted(discarded.items()))

def features(visits):
    day=np.array([v['day'] for v in visits],dtype=float)*2*math.pi/7
    hour=np.array([v['hour'] for v in visits],dtype=float)*2*math.pi/24
    duration=StandardScaler().fit_transform(np.log1p([[v['minutes']] for v in visits])).reshape(-1)
    # Do NOT scale sin/cos separately: that would distort each unit circle.
    return np.column_stack([np.sin(day),np.cos(day),np.sin(hour),np.cos(hour),duration])

def analyze(events):
    visits,discarded=closed_visits(events)
    result={'estado':'datos_insuficientes','fuente':'DynamoDB EVENT# (IngresoConfirmado/EgresoConfirmado)',
        'zona_horaria':'America/La_Paz','semilla':SEED,'visitas_validas':len(visits),'descartes':discarded,
        'k':None,'silhouette':None,'grupos':[],'candidatos':[],
        'nota':'La fuente puede incluir fixtures históricos; no permite distinguirlos de otros eventos confirmados.'}
    if len(visits)<MIN_VISITS:
        result['motivo']=f'Se requieren al menos {MIN_VISITS} visitas cerradas válidas.';return result
    x=features(visits)
    distinct=len(np.unique(np.round(x,10),axis=0))
    result['observaciones_distintas']=distinct
    if distinct<3:
        result['motivo']='Se requieren al menos tres combinaciones distintas de día, hora y duración.';return result
    candidates=[]
    with threadpool_limits(limits=1):
        for k in range(2,min(6,len(visits)//4,distinct-1)+1):
            labels=KMeans(n_clusters=k,random_state=SEED,n_init=20,algorithm='lloyd').fit_predict(x)
            counts=np.bincount(labels,minlength=k)
            if len(np.unique(labels))!=k or min(counts)<3: continue
            score=float(silhouette_score(x,labels,metric='euclidean',sample_size=min(2000,len(x)),random_state=SEED))
            candidates.append((score,k,labels))
            result['candidatos'].append({'k':k,'silhouette':round(score,6)})
    if not candidates:
        result['motivo']='No hay una partición con al menos tres visitas por grupo.';return result
    # Highest silhouette; choose the smaller K on ties. No prescribed K=3.
    score,k,labels=max(candidates,key=lambda item:(item[0],-item[1]))
    groups=[]
    for label in range(k):
        rows=[v for v,c in zip(visits,labels) if c==label]
        days=Counter(v['day'] for v in rows)
        hours=Counter(int(v['hour']) for v in rows)
        groups.append({'cantidad':len(rows),
            'dias_frecuentes':[{'dia':DAYS[d],'cantidad':n} for d,n in sorted(days.items(),key=lambda p:(-p[1],p[0]))[:3]],
            'horarios_frecuentes':[{'franja':f'{h:02d}:00–{(h+1)%24:02d}:00','cantidad':n} for h,n in sorted(hours.items(),key=lambda p:(-p[1],p[0]))[:3]],
            'duracion_mediana_minutos':round(float(np.median([v['minutes'] for v in rows])),4)})
    # Stable presentation independent of arbitrary K-Means label numbers.
    groups.sort(key=lambda g:(-g['cantidad'],g['dias_frecuentes'][0]['dia'],g['horarios_frecuentes'][0]['franja'],g['duracion_mediana_minutos']))
    result.update(estado='listo',k=k,silhouette=round(score,6),grupos=[dict(grupo=i+1,**g) for i,g in enumerate(groups)])
    return result

if __name__=='__main__':
    try:
        payload=json.load(sys.stdin)
        if not isinstance(payload,list) or len(payload)>50000: raise ValueError('Invalid input')
        print(json.dumps(analyze(payload),ensure_ascii=False,allow_nan=False))
    except Exception:
        print(json.dumps({'estado':'error','error':'No se pudo calcular el agrupamiento.'}));sys.exit(1)
