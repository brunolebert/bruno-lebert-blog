"""TempoGéo ODbL repère bâtiment: keep only classes 1 and 2, no addresses,
no corporate owner details, no household-level information. Separate database.
"""
from pathlib import Path
import gzip,csv,hashlib,collections,json,math,re,sys
if len(sys.argv)!=3:raise SystemExit('Usage: build-2026.py SOURCE_CSV_GZ OUTPUT_DIR')
source=Path(sys.argv[1]);out=Path(sys.argv[2]);assert not out.exists();out.mkdir(parents=True)
source_sha=hashlib.file_digest(source.open('rb'),'sha256').hexdigest();assert source_sha=='ea95e75d0869242e09551aa8314795ec744c4df4a287689e34e4f71fa20570a1'
# Stable 16-bit Morton ordering on normalized department bounding boxes for compact geographically-local chunks.
def morton(x,y):
 def part(v):v&=0xffff;v=(v|(v<<8))&0x00ff00ff;v=(v|(v<<4))&0x0f0f0f0f;v=(v|(v<<2))&0x33333333;v=(v|(v<<1))&0x55555555;return v
 return part(x)|(part(y)<<1)
def compact(o):return json.dumps(o,ensure_ascii=False,separators=(',',':')).encode('utf-8')
counts=collections.Counter();excluded=collections.Counter();seen={};dupes=[];deps=collections.defaultdict(list);count_geo=collections.Counter()
with gzip.open(source,'rt',encoding='utf-8-sig',newline='') as f:
 reader=csv.DictReader(f,delimiter=';');need={'code_insee','dep','certitude_sociale','id_bat','lon','lat'};assert need.issubset(reader.fieldnames)
 for r in reader:
  status=r['certitude_sociale'];counts[status]+=1
  if status not in ('1 Sûr','2 Probable'):continue
  code,dep,idb=r['code_insee'],r['dep'],r['id_bat'];key=1 if status=='1 Sûr' else 2
  if not re.fullmatch(r'(?:[0-9]{5}|2[AB][0-9]{3})',code) or not re.fullmatch(r'(?:[0-9]{2,3}|2A|2B)',dep) or not re.fullmatch(r'BATIMENT[0-9A-Z]{16}',idb):excluded['invalid_join_key']+=1;continue
  try:x,y=float(r['lon']),float(r['lat'])
  except ValueError:excluded['missing_coordinate']+=1;continue
  if not all(map(math.isfinite,(x,y))) or not(-180<=x<=180 and -90<=y<=90) or (x==0 and y==0):excluded['invalid_coordinate']+=1;continue
  row=[round(x,6),round(y,6),code,key,idb[8:]]
  if idb in seen:dupes.append((idb,seen[idb],row));excluded['duplicate_id']+=1;continue
  seen[idb]=row;deps[dep].append(row);count_geo[code]+=1
assert len(counts)==4 and sum(counts.values())==1064172,counts
assert counts['1 Sûr']==646655 and counts['2 Probable']==54629,counts
assert not dupes, f'Duplicates require qualification: {dupes[:2]}'
index={};max_size=0;total=0
for dep,rows in sorted(deps.items()):
 xmin=min(r[0] for r in rows);xmax=max(r[0] for r in rows);ymin=min(r[1] for r in rows);ymax=max(r[1] for r in rows)
 def sk(r):return morton(int(65535*(r[0]-xmin)/max(xmax-xmin,1e-8)),int(65535*(r[1]-ymin)/max(ymax-ymin,1e-8)))
 rows.sort(key=lambda r:(sk(r),r[4]))
 for start in range(0,len(rows),5000):
  block=rows[start:start+5000];name=f'{dep}-{start//5000:02d}.json.gz';bbox=[min(r[0] for r in block),min(r[1] for r in block),max(r[0] for r in block),max(r[1] for r in block)];raw=gzip.compress(compact({'schema':'cim-social-building-group-1','edition':'2026','rows':block}),compresslevel=9,mtime=0);(out/name).write_bytes(raw);max_size=max(max_size,len(raw));total+=len(raw);index[name]={'bbox':bbox,'count':len(block),'sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw)}
meta={'schema':'cim-social-building-index-1','edition':'2026','source':'https://www.data.gouv.fr/datasets/batiments-du-parc-du-logement-social-2026/','source_file':'https://static.data.gouv.fr/resources/batiments-du-parc-du-logement-social-2026/20261124-205009/bati-social-fr-api.csv.gz','source_sha256':source_sha,'license':'ODbL 1.0','license_url':'https://opendatacommons.org/licenses/odbl/1-0/','attribution':'Bâtis du parc social 2026, © TempoGéo — d’après le RPLS (SDES), les fichiers des personnes morales (DGFiP), SIRENE (INSEE), la BD TOPO (IGN), la Base Adresse Nationale et le Référentiel National des Bâtiments — ODbL 1.0','description':'Identification statistique, non juridique et non opposable. Classes 1 « Sûr » et 2 « Probable » uniquement. Point de repère du bâti, pas adresse de logement ni identité de ses occupants. Les annexes et les cas incertains sont exclus ; l’absence de repère n’exclut pas un logement social.','fields':['longitude','latitude','code_insee','certitude_1_ou_2','suffixe_identifiant_BATIMENT'],'counts_source':dict(counts),'counts_excluded':dict(excluded),'points':len(seen),'communes':len(count_geo),'groups':index}
meta.update({'dataset_id':'6afadc3435fcd7291480ced4','producer_id':'6af743a8f704039ac13cf6ca','resource_id':'765dd42c-13dc-4179-8882-4376afc074b4','resource_sha1':'91eddf209eb879e60c839a067db990ecd5ddae08','resource_last_modified':'2026-11-24T20:50:23.880000+00:00'});meta['attribution']=meta['attribution'].replace('d’après',"d'après");(out/'index.json').write_bytes(compact(meta));print(json.dumps({'source_sha':source_sha,'source_counts':dict(counts),'exclusions':dict(excluded),'points':len(seen),'communes':len(count_geo),'groups':len(index),'bytes':total,'max_shard':max_size,'index_bytes':(out/'index.json').stat().st_size,'examples':{c:count_geo[c] for c in ('13036','44043','13205','97411','75056','75101','69123','69381')}},ensure_ascii=False))
