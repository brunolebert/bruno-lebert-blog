import copy,unittest
from stage import projection,fingerprint,installed
from pathlib import Path
import json
class Guard(unittest.TestCase):
 def setUp(self):
  self.c={'identifier':'DS_RP_SERIE_HISTORIQUE','creator':'Insee','publisher':{'id':'INSEE'},'status':{'id':'publie'},'accessRights':[{'content':'Public','lang':'fr'}],'temporal':{'endPeriod':'2023-01-01T00:00:00'},'spatialTemporal':'2026-01-01T01:00:00','uuid':'x','modified':'2026-06-25T12:00:07','relations':[{'url':[{'content':'https://www.insee.fr/fr/statistiques/9003931?sommaire=9003940','lang':'fr'}]}],'product':[{'id':'DS_RP_SERIE_HISTORIQUE_2023_CSV_FR','language':'FR','accessURL':'https://api.insee.fr/melodi/file/DS_RP_SERIE_HISTORIQUE/DS_RP_SERIE_HISTORIQUE_2023_CSV_FR','format':'CSV','packageFormat':'application/zip','byteSize':18999257,'modified':'2026-06-03T16:15:32'}]}
 def changed(self,fn):
  y=copy.deepcopy(self.c);fn(y);self.assertNotEqual(fingerprint(projection(self.c)),fingerprint(projection(y)))
 def bad(self,fn):
  y=copy.deepcopy(self.c);fn(y)
  with self.assertRaises((ValueError,KeyError)):projection(y)
 def test_edition(self):
  self.assertEqual(projection(self.c)['year'],2023);self.changed(lambda x:x['product'][0].update(modified='2026-06-04T00:00:00'));self.changed(lambda x:x.update(modified='2026-07-01T00:00:00'))
 def test_identity(self):self.bad(lambda x:x.update(creator='Other'))
 def test_public(self):self.bad(lambda x:x.update(accessRights=[]))
 def test_redirect(self):self.bad(lambda x:x['product'][0].update(accessURL='https://example.com/data.zip'))
 def test_size(self):self.bad(lambda x:x['product'][0].update(byteSize=30000001))
 def test_product(self):self.bad(lambda x:x.update(product=[]))
 def test_year(self):self.bad(lambda x:x.update(temporal={'endPeriod':'2022-01-01'}))
 def test_page(self):self.bad(lambda x:x.update(relations=[]))
if __name__=='__main__':unittest.main()
