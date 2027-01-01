from stage import describe,changed,fingerprint,DATASET,SELECT
from build import rate
import copy
m={'id':DATASET,'organization':{'id':'534fff8ea3a7292c64a77f02'},'license':'lov2','last_modified':'2026-05-21T15:52:39.774000+00:00'}
s={'dataset_id':'fiscalite-locale-des-particuliers','metas':{'default':{'publisher':'DGFIP','license':'Licence Ouverte v2.0 (Etalab)','modified':m['last_modified'],'data_processed':m['last_modified']}},'fields':[{'name':x} for x in SELECT.split(',')]}
y={'total_count':5,'results':[{'exercice':str(z),'nombre':n} for z,n in [(2025,34874),(2024,34934),(2023,34944),(2022,34953),(2021,34963)]]}
d=describe(m,s,y);assert d['year']==2025 and d['source_rows']==34874 and not changed(d,d)
assert changed(dict(d,source_rows=34875),d);assert fingerprint(d)!=fingerprint(dict(d,source_rows=34875))
def fails(fn):
    try:fn()
    except (ValueError,AssertionError):return
    raise AssertionError('unsafe condition accepted')
fails(lambda:describe(dict(m,license='unknown'),s,y))
fails(lambda:describe(m,s,{'total_count':4,'results':y['results'][:-1]}))
fails(lambda:changed(dict(d,year=2024),d))
v=copy.deepcopy(s);v['fields']=v['fields'][:-1];fails(lambda:describe(m,v,y))
fails(lambda:rate('2.0001'));assert rate('101.13')==101130 and rate('0')==0 and rate('') is None
print('PASS fiscalité : qualification source, changements, zéros distincts et format de taux')

# Exercise the exact urllib path, including the response observed by scheduled QA.
from stage import receive, API
from unittest.mock import patch
import gzip, io
class Response(io.BytesIO):
    def __init__(self,body,encoding=None,url=API):
        super().__init__(body);self.headers={} if encoding is None else {'Content-Encoding':encoding};self.url=url
    def geturl(self):return self.url
def simulate(body,encoding=None,limit=1000,url=API):
    with patch('stage.urllib.request.urlopen',return_value=Response(body,encoding,url)) as op:
        result=receive(API,limit)
        assert op.call_args.args[0].get_header('Accept-encoding')=='identity'
        return result
raw=b'{"id":"official"}'
assert simulate(raw)==raw
assert simulate(gzip.compress(raw),'gzip')==raw
assert simulate(gzip.compress(raw))==raw
assert simulate(gzip.compress(raw),'identity')==raw
assert simulate(gzip.compress(raw),'x-gzip')==raw
assert simulate(b'a'*1000,limit=1000)==b'a'*1000
fails(lambda:simulate(raw,'br'))
fails(lambda:simulate(raw,'gzip'))
fails(lambda:simulate(b'a'*1001,limit=1000))
fails(lambda:simulate(gzip.compress(b'a'*1001),limit=1000))
fails(lambda:simulate(raw,url='https://example.com/'))
try:simulate(gzip.compress(raw)[:-4],'gzip')
except (EOFError, OSError):pass
else:raise AssertionError('truncated gzip accepted')
print('PASS fiscalité : 12 cas de transport, dont gzip sans annonce, limites et refus')
