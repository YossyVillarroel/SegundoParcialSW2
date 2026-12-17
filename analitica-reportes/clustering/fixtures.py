"""In-memory synthetic visits only. Never writes DynamoDB or queues."""
from datetime import datetime,timedelta,timezone
import random
import uuid
from analyze import analyze

def event(visit,kind,when,suffix=''):
    return {'eventId':str(uuid.uuid5(uuid.NAMESPACE_URL,f'patterns-test-{visit}-{kind}-{suffix}')),
        'visitaId':f'{visit:024x}','tipo':kind,'fecha':when.isoformat(timespec='milliseconds').replace('+00:00','Z')}

def known_patterns():
    rng=random.Random(20261112)
    monday=datetime(2026,1,5,tzinfo=timezone(timedelta(hours=-4)))
    events=[]
    # Monday mornings/30 min, Wednesday afternoons/90 min, Saturday nights/180 min.
    for group,(day,hour,duration) in enumerate([(0,8,30),(2,14,90),(5,20,180)]):
        for i in range(18):
            entry=monday+timedelta(weeks=i,days=day,hours=hour,minutes=rng.uniform(1,8))
            exit=entry+timedelta(minutes=duration+rng.uniform(-2,2))
            visit=1000+group*100+i
            events.extend([event(visit,'IngresoConfirmado',entry),event(visit,'EgresoConfirmado',exit)])
    rng.shuffle(events)
    return events

if __name__=='__main__':
    import json
    result=analyze(known_patterns())
    result.update(simulado=True,fuente='Prueba simulada en memoria, sin escribir en DynamoDB',nota='54 visitas sintéticas, tres patrones conocidos.')
    print(json.dumps(result,ensure_ascii=False))
