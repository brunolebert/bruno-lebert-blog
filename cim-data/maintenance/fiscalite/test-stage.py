from stage import describe,changed,fingerprint,DATASET,SELECT
from build import rate
import copy
m={'id':DATASET,'organization':{'id':'534fff8ea3a7292c64a77f02'},'license':'lov2','last_modified':'2026-05-21T15:52:39.774000+00:00'}
s={'dataset_id':'fiscalite-locale-des-particuliers','metas':{'default':{'publisher':'DGFIP','license':'Licence Ouverte v2.0 (Etalab)','modified':m['last_modified'],'data_processed':m['last_modified']}},'fields':[{'name':x} for x in SELECT.split(',')]}
y={'total_count':2,'results':[{'exercice':'2025','nombre':34874},{'exercice':'2024','nombre':34934}]}
d=describe(m,s,y);assert d['year']==2025 and d['source_rows']==34874 and not changed(d,d)
assert changed(dict(d,source_rows=34875),d);assert fingerprint(d)!=fingerprint(dict(d,source_rows=34875))
def fails(fn):
    try:fn()
    except (ValueError,AssertionError):return
    raise AssertionError('unsafe condition accepted')
fails(lambda:describe(dict(m,license='unknown'),s,y))
fails(lambda:changed(dict(d,year=2024),d))
v=copy.deepcopy(s);v['fields']=v['fields'][:-1];fails(lambda:describe(m,v,y))
fails(lambda:rate('2.0001'));assert rate('101.13')==101130 and rate('0')==0 and rate('') is None
print('PASS fiscalité : qualification source, changements, zéros distincts et format de taux')
