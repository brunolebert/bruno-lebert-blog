import unittest
from stage import describe,changed,period,fingerprint,DATASET,PRODUCER,BASE
from build import kind,departments
RES=[{'title':'Statistiques totales DVF','url':BASE+'stats_whole_period.csv','format':'csv','id':'whole','filesize':30643518,'last_modified':'2026-10-21T10:26:57+00:00'},{'title':'Statistiques mensuelles DVF','url':BASE+'stats_dvf.csv','format':'csv','id':'monthly','filesize':271826428,'last_modified':'2026-10-21T10:26:56+00:00'}]
META={'id':DATASET,'organization':{'id':PRODUCER},'license':'lov2','resources':RES,'temporal_coverage':{'start':'2018-07-01','end':'2023-06-30'}}
M=describe(META)
OLD={'resource_id':'whole','source_bytes':30643518,'resource_last_modified':RES[0]['last_modified'],'period_proof':{'monthly_resource_id':'monthly','monthly_source_bytes':271826428,'monthly_last_modified':RES[1]['last_modified']}}
def range_fixture(m,tail):
 return ([f'2026-{i:02}' for i in range(1,7)] if tail else [f'2021-{i:02}' for i in range(7,13)],'a'*64)
class Test(unittest.TestCase):
 def test_unchanged(self):self.assertFalse(changed(M,OLD));self.assertEqual(fingerprint(M),fingerprint(describe(META)))
 def test_new(self):self.assertTrue(changed({**M,'total':{**M['total'],'filesize':30643519}},OLD))
 def test_rollback(self):
  with self.assertRaises(AssertionError):changed({**M,'total':{**M['total'],'last_modified':'2026-04-20T08:00:00Z'}},OLD)
 def test_licence(self):
  with self.assertRaises(AssertionError):describe({**META,'license':'other'})
 def test_unsynced(self):
  with self.assertRaises(AssertionError):describe({**META,'resources':[RES[0],{**RES[1],'last_modified':'2026-04-10T00:00:00Z'}]})
 def test_range_period(self):
  p=period(M['monthly'],range_fixture);self.assertEqual(p['start'],'2021-07-01');self.assertEqual(p['end'],'2026-06-30')
 def test_range_gap(self):
  with self.assertRaises(AssertionError):period(M['monthly'],lambda m,tail:([f'2025-{i:02}' for i in range(7,13)],'a'*64) if tail else range_fixture(m,tail))
 def test_price(self):
  self.assertEqual(kind({'nb_ventes_whole_maison':'85','moy_prix_m2_whole_maison':'585309','med_prix_m2_whole_maison':'3449'},'maison'),[85,None,3449,'prix_source_hors_borne'])
  self.assertEqual(kind({'nb_ventes_whole_maison':'22','moy_prix_m2_whole_maison':'10614','med_prix_m2_whole_maison':'8182'},'maison'),[22,None,None,None])
  self.assertEqual(kind({'nb_ventes_whole_maison':'','moy_prix_m2_whole_maison':'','med_prix_m2_whole_maison':''},'maison'),[None,None,None,None])
 def test_departments(self):
  names={str(i).zfill(2):'Dept '+str(i) for i in range(1,102)}
  row={f'{a}_whole_{t}':v for t in ('appartement','maison') for a,v in [('nb_ventes','100'),('moy_prix_m2','3000'),('med_prix_m2','2900')]}
  rows={k:row for k in names};r=departments(rows,{**row,'echelle_geo':'nation'},names,'2026-10-21','2021-07-01','2026-06-30','fixture')
  self.assertEqual(len(r['rows']),101);self.assertEqual(r['national'],[[100,3000,2900],[100,3000,2900]])
  with self.assertRaises(AssertionError):departments({**rows,'XXX':row},{**row,'echelle_geo':'nation'},names,'2026-10-21','2021-07-01','2026-06-30','fixture')
if __name__=='__main__':unittest.main()
