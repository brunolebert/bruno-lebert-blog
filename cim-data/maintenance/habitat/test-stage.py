import unittest,datetime
from urllib.error import HTTPError
from stage import describe_abc,describe_rent,changed,discover,fingerprint,without_hash
from build import resource_proof,rent_row,select_abc,ABC_DATASET,ORG,RENT_SLUG_PREFIX,TYPES
BASE='https://static.data.gouv.fr/resources/test/'
def res(id,fmt='csv',title='test'):
 return {'id':id,'format':fmt,'title':title,'url':BASE+id+'.'+fmt,'filesize':2000,'last_modified':'2026-07-03T09:13:15.092000+00:00','checksum':None}
def meta(id,resources,title='x'):return {'id':id,'organization':{'id':ORG},'license':'lov2','resources':resources,'title':title}
A=meta(ABC_DATASET,[res('abc',title='Liste ensemble des communes - Zonage ABC en vigueur 26 juin 2026.csv')])
L=meta('693aa2feed1bf4da603faa49',[res(k,title=v) for k,v in TYPES.items()]+[res('guide','pdf',"Guide d'utilisation des données - Dictionnaire de variables")],title="Carte des loyers - Indicateurs de loyers d'annonce par commune en 2025")
AD=describe_abc(A);LD=describe_rent(L)
AO={'effective_iso':AD['effective_iso'],'source_file':AD['resource']};LO={'edition':'2025','source_files':LD['resources'],'guide_source':LD['guide']}
class Tests(unittest.TestCase):
 def test_abc_unchanged(self):self.assertFalse(changed(AD,AO));self.assertEqual(fingerprint(AD),fingerprint(describe_abc(A)))
 def test_abc_newer(self):
  r=res('new',title='Liste ensemble des communes - Zonage ABC en vigueur 5 septembre 2026.csv');r['last_modified']='2026-09-10T00:00:00+00:00';m=describe_abc({**A,'resources':A['resources']+[r]});self.assertEqual(m['effective_iso'],'2026-09-05');self.assertTrue(changed(m,AO))
 def test_abc_ambiguous(self):
  with self.assertRaises(AssertionError):describe_abc({**A,'resources':A['resources']*2})
 def test_abc_rollback(self):
  with self.assertRaises(AssertionError):changed({**AD,'effective_iso':'2026-01-01'},AO)
 def test_licence(self):
  with self.assertRaises(AssertionError):describe_abc({**A,'license':'other'})
  with self.assertRaises(AssertionError):describe_rent({**L,'license':'other'})
 def test_rent_unchanged(self):self.assertFalse(changed(LD,LO))
 def test_new_guide(self):self.assertTrue(changed({**LD,'guide':{**LD['guide'],'size':2001}},LO))
 def test_rent_new_year(self):self.assertTrue(changed({**LD,'year':'2026'},LO))
 def test_rent_rollback(self):
  with self.assertRaises(AssertionError):changed({**LD,'year':'2024'},LO)
 def test_no_new_rent(self):
  now=datetime.date.today().year
  if now-2025>4 or now<2025:self.skipTest('fixture outside lookup window')
  def fetch(slug):
   if slug==RENT_SLUG_PREFIX+'2025':return L
   raise HTTPError('https://www.data.gouv.fr/',404,'absent',{},None)
  d,_=discover('loyers',LO,fetch);self.assertEqual(d,LD)
 def test_model_rounding_and_flags(self):
  d={'loypredm2':'12,345','lwr.IPm2':'1,00','upr.IPm2':'30,00','R2_adj':'0,4999','TYPPRED':'maille','nbobs_com':'3','nbobs_mail':'500'}
  self.assertEqual(rent_row(d),[1235,100,3000,1,3,500,500,7])
if __name__=='__main__':unittest.main()
