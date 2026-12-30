import importlib.util,unittest
from pathlib import Path
p=Path(__file__).with_name('stage.py');spec=importlib.util.spec_from_file_location('stage',p);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class Tests(unittest.TestCase):
 def setUp(self):
  self.meta={n:{'etag':'"tag"','bytes':1000} for n in m.FILES};self.old={'sources':self.meta}
 def test_same(self):self.assertFalse(m.changed(self.old,self.meta))
 def test_changed(self):self.assertTrue(m.changed(self.old,{**self.meta,'commune.csv':{'etag':'"changed"','bytes':1000}}))
 def test_length(self):self.assertTrue(m.changed(self.old,{**self.meta,'commune.csv':{'etag':'"tag"','bytes':1001}}))
 def test_fingerprint(self):self.assertEqual(m.fingerprint(self.meta),m.fingerprint(dict(reversed(list(self.meta.items())))))
 def test_url(self):
  self.assertTrue(m.allowed(m.BASE+'commune.csv','commune.csv'));self.assertFalse(m.allowed('https://evil.invalid/fixe/maconnexioninternet/statistiques/last/commune/commune.csv','commune.csv'))
 def test_date(self):
  with self.assertRaises(AssertionError):m.compare_candidate({'date':'2026-09-30','communes':34877,'locaux':45292856},{'date':'2026-06-30','communes':34877,'locaux':45292856})
 def test_alert(self):self.assertTrue(m.compare_candidate({'date':'2026-09-30','communes':34877,'locaux':45292856},{'date':'2026-12-31','communes':31000,'locaux':45292856}))
if __name__=='__main__':unittest.main()
