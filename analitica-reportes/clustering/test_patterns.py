import math
import random
import unittest
from datetime import datetime,timedelta,timezone
import numpy as np
from analyze import analyze,closed_visits,features
from fixtures import known_patterns,event

class PatternsTest(unittest.TestCase):
    def test_known_patterns_select_three(self):
        result=analyze(known_patterns())
        self.assertEqual(result['estado'],'listo')
        self.assertEqual(result['visitas_validas'],54)
        self.assertEqual(result['k'],3)
        self.assertGreater(result['silhouette'],.9)
        self.assertEqual(sorted(g['cantidad'] for g in result['grupos']),[18,18,18])
        self.assertEqual({g['dias_frecuentes'][0]['dia'] for g in result['grupos']},{'Lunes','Miércoles','Sábado'})
        self.assertEqual(sorted(round(g['duracion_mediana_minutos']/30) for g in result['grupos']),[1,3,6])

    def test_order_and_seed_are_reproducible(self):
        data=known_patterns();expected=analyze(data);random.Random(3).shuffle(data)
        self.assertEqual(analyze(data),expected)

    def test_exclude_open_duplicate_and_invalid(self):
        now=datetime(2026,1,5,12,tzinfo=timezone.utc)
        data=known_patterns()
        data.append(event(1,'IngresoConfirmado',now))
        data.append(event(2,'EgresoConfirmado',now))
        for visit,minutes in [(3,0),(4,-1),(5,1441)]:
            data.extend([event(visit,'IngresoConfirmado',now),event(visit,'EgresoConfirmado',now+timedelta(minutes=minutes))])
        data.extend([event(6,'IngresoConfirmado',now),event(6,'IngresoConfirmado',now,'second'),event(6,'EgresoConfirmado',now+timedelta(minutes=10))])
        malformed=event(7,'IngresoConfirmado',now);malformed['fecha']='invalid'
        data.extend([malformed,event(7,'EgresoConfirmado',now)])
        data.append(dict(data[0]))
        result=analyze(data)
        self.assertEqual(result['visitas_validas'],54)
        self.assertEqual(result['descartes'],{'duraciones_invalidas':4,'reentregas_ignoradas':1,'visitas_abiertas_o_incompletas':2,'visitas_duplicadas':1})

    def test_conflicting_event_id_excludes_both_visits(self):
        data=known_patterns();conflict=dict(data[0]);conflict['visitaId']='f'*24;data.append(conflict)
        self.assertEqual(analyze(data)['visitas_validas'],53)

    def test_la_paz_day_and_timezone_required(self):
        now=datetime(2026,1,5,1,30,tzinfo=timezone.utc) # Monday UTC, Sunday 21:30 La Paz.
        rows=[event(1,'IngresoConfirmado',now),event(1,'EgresoConfirmado',now+timedelta(minutes=20))]
        visits,_=closed_visits(rows)
        self.assertEqual(visits[0]['day'],6);self.assertEqual(visits[0]['hour'],21.5)
        rows[0]['fecha']='2026-01-05T01:30:00'
        self.assertEqual(closed_visits(rows)[0],[])

    def test_cyclic_boundaries_are_close(self):
        x=features([{'day':6,'hour':23.99,'minutes':30},{'day':0,'hour':.01,'minutes':30},{'day':3,'hour':12,'minutes':30}])
        self.assertLess(np.linalg.norm(x[0]-x[1]),np.linalg.norm(x[1]-x[2]))
        self.assertLess(np.linalg.norm(x[0,2:4]-x[1,2:4]),.01)

    def test_insufficient_empty_small_or_identical(self):
        self.assertEqual(analyze([])['estado'],'datos_insuficientes')
        self.assertEqual(analyze(known_patterns()[:10])['k'],None)
        now=datetime(2026,1,5,12,tzinfo=timezone.utc);events=[]
        for i in range(20):events.extend([event(i,'IngresoConfirmado',now),event(i,'EgresoConfirmado',now+timedelta(minutes=30))])
        result=analyze(events)
        self.assertEqual(result['estado'],'datos_insuficientes');self.assertEqual(result['observaciones_distintas'],1)

    def test_response_contains_only_aggregates(self):
        import json
        text=json.dumps(analyze(known_patterns()))
        for field in ['eventId','visitaId','miembroId','qrCode','email']:
            self.assertNotIn(field,text)

if __name__=='__main__':unittest.main()
