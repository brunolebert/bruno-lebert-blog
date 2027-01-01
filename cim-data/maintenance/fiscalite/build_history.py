#!/usr/bin/env python3
"""Compact five-year DGFiP published-rate history, not actual tax bills."""
from pathlib import Path
import argparse, gzip, json, hashlib
from build import read,norm,dump,digest,SOURCE

SCHEMA='cim-fiscalite-history-1'
GROUP='cim-fiscalite-history-group-1'
FIELDS=['tfb','commune','epci','teom','th','majoration_thrs','th_commune']

def build_history(inputs,out,edition,modified,excluded=()):
    years=sorted(inputs)
    assert len(years)==5 and years==list(range(years[-1]-4,years[-1]+1)) and years[-1]==edition
    rows={y:read(inputs[y],y) for y in years}
    hashes={str(y):digest(Path(inputs[y]).read_bytes()) for y in years}
    groups={}; gaps=0; mismatch=0
    for code,(name,*current) in rows[edition].items():
        if code in excluded:continue
        history=[]
        for y in years:
            old=rows[y].get(code)
            if old is None:
                history.append(None);gaps+=1;continue
            if norm(old[0])!=norm(name):
                history.append(None);gaps+=1;mismatch+=1;continue
            history.append(list(old[1:]))
        groups.setdefault(code[0],{})[code]=history
    out=Path(out);out.mkdir(parents=True,exist_ok=False)
    idx={'schema':SCHEMA,'source':SOURCE,'licence':'Licence Ouverte 2.0','modified':modified,'years':years,'fields':FIELDS,'scale':1000,'rows':sum(map(len,groups.values())),'missing_year_cells':gaps,'different_name_cells':mismatch,'source_rows':{str(y):len(rows[y]) for y in years},'source_sha256':hashes,'parts':{}}
    for key,rs in sorted(groups.items()):
        blob=gzip.compress(dump({'schema':GROUP,'years':years,'rows':rs}),compresslevel=9,mtime=0)
        (out/(key+'.json.gz')).write_bytes(blob)
        idx['parts'][key]={'rows':len(rs),'sha256':digest(blob),'bytes':len(blob)}
    (out/'index.json').write_bytes(dump(idx))
    return idx

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--inputs',required=True,type=Path)
    p.add_argument('--current-index',required=True,type=Path)
    p.add_argument('--out',required=True,type=Path)
    a=p.parse_args()
    cur=json.loads(a.current_index.read_text())
    e=cur['year']
    inputs={y:a.inputs/str(y) for y in range(e-4,e+1)}
    assert digest(inputs[e].read_bytes())==cur['source_sha256']['latest']
    assert digest(inputs[e-1].read_bytes())==cur['source_sha256']['previous']
    index=build_history(inputs,a.out,e,cur['modified'],cur['excluded_codes'])
    assert index['rows']==cur['rows']
    print(json.dumps(index,ensure_ascii=False))
