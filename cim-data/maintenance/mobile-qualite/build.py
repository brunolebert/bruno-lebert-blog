import csv,collections,statistics,math,re,json,gzip,pathlib,hashlib
ROOT=pathlib.Path(__file__).parent; OUT=ROOT/'packed';OUT.mkdir(exist_ok=True)
OPS=['Orange','Bouygues','Free','SFR']
METRICS={'DOWNLOAD':('bitrate_dl','down'),'UPLOAD':('bitrate_ul','up'),'LATENCY':('latency_result','latency'),'WEB':('loaded_in_less_5_secondes','web5'),'STREAM':('quality_correct','video'),'VOIX':('crspa','voice'),'SMS':('sms_success','sms'),'OTT':('crspa','ott')}
SITUATIONS={'INDOOR':'int','OUTDOOR':'ext'}
SOURCES={'data.csv':'062f528d56e493b53580b1198e4861b39d97ca514bdafc355b5864b28197c544','voix.csv':'2770cc07d9f41cbc1d0420022a51ca45bd9ad50a33abeacbcc758171821460be'}
groups=collections.defaultdict(lambda:collections.defaultdict(lambda:collections.defaultdict(list)))
counts=collections.Counter(); drops=collections.Counter()
for name,sha in SOURCES.items():
 p=ROOT/name;assert hashlib.sha256(p.read_bytes()).hexdigest()==sha
 with p.open(encoding='utf-8-sig',newline='') as f:
  for row in csv.DictReader(f,delimiter=';'):
   prot=row['protocole'];counts[prot]+=1;op=row['operator'];s=SITUATIONS.get(row['situation']);m=METRICS.get(prot)
   if not s or not m or op not in OPS or row['descoping']=='1':drops['out-of-scope']+=1;continue
   code=row['insee_com'];dep=row['insee_dep']
   if not re.fullmatch(r'(?:\d{5}|2[AB]\d{3})',code) or not re.fullmatch(r'(?:\d{2}|2[AB])',dep) or code[:2]!=dep:drops['geography']+=1;continue
   try:lon=float(row['longitude_start']);lat=float(row['latitude_start']);assert -6<lon<11 and 40<lat<53
   except:drops['location']+=1;continue
   key,col=m[1],m[0];v=row[col]
   try:
    v=float(v);assert math.isfinite(v) and v>=0 and (v in (0,1) if key not in ('down','up','latency') else True)
   except:v=None
   position=(round(lon,3),round(lat,3))
   for area in (code,'D'+dep):groups[(area,s,key)][op][position].append(v)
data=collections.defaultdict(lambda:collections.defaultdict(dict));totals=collections.Counter()
for (area,s,key),per_op in groups.items():
 if set(per_op)!=set(OPS):continue
 shared=set.intersection(*(set(per_op[op]) for op in OPS))
 if len(shared)<3:continue
 rows=[]
 for op in OPS:
  values=[v for pos in shared for v in per_op[op][pos]];good=[v for v in values if v is not None]
  if len(good)<10:break
  if key in ('down','up','latency'):
   metric=round(statistics.median(good),1);threshold=sum(v>=30 if key=='down' else v>=3 if key=='up' else v<=50 for v in good)
  else:metric=int(sum(good));threshold=None
  rows.append([len(good),len(values)-len(good),metric,threshold])
 if len(rows)!=4:continue
 data[area][s][key]=[len(shared),rows];totals[key]+=1
parts=collections.defaultdict(dict)
for area,obj in data.items():dep=area[1:] if area.startswith('D') else area[:2];parts[dep][area]=obj
index={'schema':1,'edition':2026,'source':'https://data.arcep.fr/mobile/mesures_qualite_arcep/2026/Metropole/','documentation':'https://data.arcep.fr/mobile/mesures_qualite_arcep/documentation_qos_arcep.md','licence':'Licence Ouverte','period':'Campagne Arcep métropole mai-août 2026','operators':OPS,'measurements':{'down':'Mbit/s médiane et n≥30','up':'Mbit/s médiane et n≥3','latency':'ms médiane et n≤50','web5':'n réussis <5 s','video':'n qualité correcte','voice':'n communications 2 min sans perturbation audible','sms':'n reçus <10 s','ott':'n communications OTT 2 min sans perturbation audible'},'method':'Mesures habitation INDOOR et OUTDOOR séparées, aucun crowdsourcing. Commune ou département INSEE source. Agrégation sur cellules coordonnées arrondies à 0,001° communes aux quatre opérateurs; au minimum 3 cellules communes et 10 valeurs valides pour chacun. Valeurs manquantes comptées; débits 0 inclus; métriques par opérateur ordre [n valides, n manquants, médiane si numérique ou succès si binaire, n seuil ou null]. Pas de coordonnées stockées ni de champs personnels. Pas de garantie de couverture à adresse, pas de classement global.','parts':{},'sources_sha256':SOURCES}
for dep,part in parts.items():
 p=OUT/(dep+'.json.gz');p.write_bytes(gzip.compress(json.dumps(part,separators=(',',':'),ensure_ascii=False).encode(),mtime=0));index['parts'][dep]={'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'areas':len(part)}
(OUT/'index.json').write_text(json.dumps(index,ensure_ascii=False,separators=(',',':')))
proof={'input_rows':counts,'excluded':drops,'counts_by_metric_area_situation':totals,'communes':sum(not x.startswith('D') for x in data),'departements':sum(x.startswith('D') for x in data),'gzip_bytes':sum(x['bytes'] for x in index['parts'].values()),'witnesses':{a:data.get(a) for a in ('13055','13036','D13','31555','75056','69123','33063','44109','D84')}}
(ROOT/'proof.json').write_text(json.dumps(proof,indent=2,ensure_ascii=False));print({k:v for k,v in proof.items() if k!='witnesses'})
