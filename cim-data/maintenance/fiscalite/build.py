#!/usr/bin/env python3
"""Build a compact read-only reference of published DGFiP rates; no individual tax calculation."""
import argparse,csv,gzip,hashlib,json,re,unicodedata
from decimal import Decimal
from pathlib import Path
SOURCE='https://www.data.gouv.fr/datasets/fiscalite-locale-des-particuliers'
FIELDS=('taux_global_tfb','e12vote','e32vote','taux_plein_teom','taux_global_th','thsurtaxrstau','h12vote')
def norm(s):return re.sub(r'[^A-Z0-9]','',unicodedata.normalize('NFKD',s.upper()).encode('ascii','ignore').decode())
def rate(s):
    if not s:return None
    d=Decimal(s)*1000
    if d!=d.to_integral_value() or not 0<=d<=200000:raise ValueError(s)
    return int(d)
def read(path,year):
    out={}
    with open(path,encoding='utf-8-sig',newline='') as f:
        for x in csv.DictReader(f,delimiter=';'):
            code=x['insee_com']
            if x['exercice']!=str(year) or not re.fullmatch(r'(?:[0-9]{5}|2[AB][0-9]{3})',code) or code in out:raise ValueError(x)
            vals=[rate(x[k]) for k in FIELDS]
            flag=x['ind_majothrs']
            if flag not in ('NON','OUI') or (flag=='OUI')!=(vals[5] is not None):raise ValueError(x)
            if any(vals[i] is None for i in [0,1,2,4,6]):raise ValueError(x)
            out[code]=(x['libcom'],*vals)
    if not 34000<=len(out)<=37000:raise ValueError('unexpected count')
    return out
def dump(x): return json.dumps(x,ensure_ascii=False,separators=(',',':'),sort_keys=True).encode()+b'\n'
def digest(b):return hashlib.sha256(b).hexdigest()
def build(latest,prior,cog,out,year,modified):
    current=read(latest,year); prev=read(prior,year-1); names={x['code']:x['nom'] for x in json.loads(Path(cog).read_text())}
    groups={}; omitted=sorted(set(current)-names.keys())
    for code,(name,*v) in current.items():
        if code not in names:continue
        old=prev.get(code)
        # Exact commune code AND stable fiscal source name: avoid unqualified historical comparisons.
        old_rate=old[1] if old and norm(old[0])==norm(name) else None
        groups.setdefault(code[0],{})[code]=[names[code],*v,old_rate]
    out=Path(out);out.mkdir(parents=True,exist_ok=True)
    index={'schema':'cim-fiscalite-index-1','year':year,'modified':modified,'source':SOURCE,'licence':'Licence Ouverte 2.0','source_rows':len(current),'previous_source_rows':len(prev),'rows':sum(map(len,groups.values())),'excluded_codes':omitted,'missing_cog_codes':len(set(names)-current.keys()),'source_sha256':{'latest':digest(Path(latest).read_bytes()),'previous':digest(Path(prior).read_bytes())},'parts':{}}
    for key,rows in sorted(groups.items()):
        raw=dump({'schema':'cim-fiscalite-group-1','year':year,'rows':rows})
        data=gzip.compress(raw,compresslevel=9,mtime=0); (out/(key+'.json.gz')).write_bytes(data)
        index['parts'][key]={'rows':len(rows),'sha256':digest(data),'bytes':len(data)}
    (out/'index.json').write_bytes(dump(index));return index
if __name__=='__main__':
    p=argparse.ArgumentParser()
    for x in ('latest','prior','cog','out','modified'):p.add_argument('--'+x,required=True)
    p.add_argument('--year',required=True,type=int)
    a=p.parse_args();print(json.dumps(build(a.latest,a.prior,a.cog,a.out,a.year,a.modified),ensure_ascii=False))
