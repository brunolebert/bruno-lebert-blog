import json,pathlib,gzip,hashlib,collections
P=pathlib.Path(__file__).parent
p=P/'candidate'; i=json.loads((p/'index.json').read_text()); by=collections.defaultdict(dict)
for dep,m in i['shards'].items():
    f=p/(dep+'.json');assert hashlib.sha256(f.read_bytes()).hexdigest()==m['sha256']
    for code,row in json.loads(f.read_text()).items():
        assert code[0] and code not in by[code[0]]
        by[code[0]][code]=row
out=P/'release/cim-data/demographie';out.mkdir(parents=True,exist_ok=True)
i.pop('shards');i['parts']={}
for key,rows in sorted(by.items()):
    f=out/(key+'.json.gz');raw=json.dumps({'schema':1,'geography':i['geography'],'rows':rows},ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()
    f.write_bytes(gzip.compress(raw,compresslevel=9,mtime=0));assert json.loads(gzip.decompress(f.read_bytes()))['rows']==rows
    i['parts'][key]={'file':f.name,'sha256':hashlib.sha256(f.read_bytes()).hexdigest(),'count':len(rows)}
i['source_updated']={'population':'2026-10-13','income':'2026-08-06'}
(out/'index.json').write_text(json.dumps(i,ensure_ascii=False,separators=(',',':'))+'\n')
print('files',len(list(out.iterdir())),'bytes',sum(f.stat().st_size for f in out.iterdir()))
