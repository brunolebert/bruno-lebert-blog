import csv,collections,re,json,gzip,pathlib,hashlib,unicodedata
ROOT=pathlib.Path(__file__).parent;OUT=ROOT/'packed';OUT.mkdir(exist_ok=True)
SOURCES={'sectors.csv':'277f8ed927228e0426688ee7552ce988c8f039d092f9c74ae62c1cad436f7e79','schools.csv':'d3ddccfe4da0ede6df764719873541f080df4c5858e80fc8224fba6d027ceb85'}
for k,sha in SOURCES.items():assert hashlib.sha256((ROOT/k).read_bytes()).hexdigest()==sha
ABBR={'BD':'BOULEVARD','BLVD':'BOULEVARD','AV':'AVENUE','RTE':'ROUTE','CHE':'CHEMIN','CH':'CHEMIN','IMP':'IMPASSE','ALL':'ALLEE','PL':'PLACE','SQ':'SQUARE','ST':'SAINT','STE':'SAINTE'}
def norm(s):
 s=unicodedata.normalize('NFD',str(s or '').upper().replace('Œ','OE').replace('Æ','AE'));s=''.join(c for c in s if unicodedata.category(c)!='Mn')
 return ' '.join(ABBR.get(x,x) for x in re.findall(r'[A-Z0-9]+',s))
def dep(c):return c[:3] if c.startswith(('97','98')) else c[:2]
areas={};tot=collections.Counter();uai=set();source_depts=set()
def n(x):
 try:
  f=float(x);return int(f) if f.is_integer() and 0<=f<=999999 else None
 except:return None
with (ROOT/'sectors.csv').open(encoding='utf-8-sig',newline='') as f:
 for r in csv.DictReader(f,delimiter=';'):
  tot['source_rows']+=1;c=r['code_insee'];u=r['code_rne'];assert re.fullmatch(r'(?:\d{5}|2[AB]\d{3})',c) and re.fullmatch(r'\d{7}[A-Z]',u);source_depts.add(r['code_departement']);uai.add(u)
  a=areas.setdefault(c,{'name':r['libelle_commune'],'n':0,'u':set(),'s':collections.defaultdict(set),'i':0,'un':set()});a['n']+=1
  if r['secteur_unique']=='O':
   a['u'].add(u);tot['unique_rows']+=1;continue
  assert r['secteur_unique']=='N';tot['street_rows']+=1
  street=norm(r['type_et_libelle']);lo=n(r['No_de_voie_debut']);hi=n(r['No_de_voie_fin']);p={'PI':0,'P':2,'I':1}.get(r['parite'])
  if not street or lo is None or hi is None or lo>hi or p is None:
   a['i']+=1;a['un'].add(u);tot['unresolved_rows']+=1;continue
  suffix1=r['indice_de_repetition_debut'].strip().upper();suffix2=r['indice_de_repetition_fin'].strip().upper();postal=r['code_postal'];loc=norm(r['lieu_dit'])
  assert not suffix1 or re.fullmatch('[A-Z]',suffix1);assert not suffix2 or re.fullmatch('[A-Z]',suffix2)
  assert not postal or re.fullmatch('[0-9]{5}',postal)
  # retain raw locality, normalized street and exact range, parity, UAI; no approximate geographical join.
  rule=(lo,hi,p,suffix1,suffix2,u,postal,loc);a['s'][street].add(rule);tot['matchable_rows']+=1
school={}
with (ROOT/'schools.csv').open(encoding='utf-8-sig',newline='') as f:
 for r in csv.DictReader(f,delimiter=';'):
  u=r['numero_uai']
  if u not in uai:continue
  assert u not in school
  school[u]=[r['appellation_officielle'],r['adresse_uai'],r['code_postal_uai'],r['libelle_commune'],r['etat_etablissement_libe'],r['secteur_public_prive_libe'],r['nature_uai_libe']]
parts=collections.defaultdict(dict)
for c,a in areas.items():
 a['u']=sorted(a['u']);a['un']=sorted(a['un']);a['s']={k:[list(x) for x in sorted(v)] for k,v in sorted(a['s'].items())}
 parts[dep(c)][c]=a
idx={'schema':1,'edition':'2026-10-09','sector_year':2026,'source':'https://data.education.gouv.fr/explore/dataset/fr-en-carte-scolaire-colleges-publics/','directory_source':'https://www.data.gouv.fr/datasets/etablissements-scolaires-1er-et-2nd-degre/','directory_date':'2026-10-20','licence':'LO 2.0','source_dataset':'60e678fececb26f4352c4f6a','directory_dataset':'6ad71e950088f37b63ef3c20','source_sha256':SOURCES,'parts':{},'communes':len(areas),'observed_departements':len(parts),'observed_source_departements':sorted(source_depts),'count_source_rows':tot['source_rows'],'unresolved_rows':tot['unresolved_rows'],'uai':len(uai),'directory_found':len(school)}
for d,p in parts.items():
 file=OUT/(d+'.json.gz');file.write_bytes(gzip.compress(json.dumps(p,separators=(',',':'),ensure_ascii=False).encode(),mtime=0));assert json.loads(gzip.decompress(file.read_bytes()))==p
 idx['parts'][d]={'file':file.name,'bytes':file.stat().st_size,'sha256':hashlib.sha256(file.read_bytes()).hexdigest(),'communes':len(p),'source_rows':sum(v['n'] for v in p.values())}
p=OUT/'schools.json.gz';p.write_bytes(gzip.compress(json.dumps(school,separators=(',',':'),ensure_ascii=False).encode(),mtime=0));idx['schools']={'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
idx.update({'source_modified': '2026-10-09T15:00:57.180000+00:00', 'source_processed': '2026-10-09T14:06:52.620000+00:00', 'directory_sha1': 'f8fc5c03f21b6e7d58e817f0809229eec774e1fc', 'directory_bytes': 29893783, 'local_haute_garonne': {'source': 'https://data.haute-garonne.fr/api/explore/v2.1/catalog/datasets/sectorisation-colleges-classes-6eme', 'publisher': 'Conseil départemental de la Haute-Garonne', 'license': 'Licence Ouverte v2.0 (Etalab)', 'verified_processed': '2026-12-31T15:02:33+00:00', 'witness': {'point': [1.425874, 43.597054], 'uai': '0311327Z', 'name': 'Collège Alphonse de Lamartine'}}})
assert sum(x['source_rows'] for x in idx['parts'].values())==499680
(OUT/'index.json').write_text(json.dumps(idx,ensure_ascii=False,separators=(',',':')))
proof={'counts':tot,'communes':len(areas),'departements':len(parts),'mixed':sum(bool(a['u']) and bool(a['s'] or a['i']) for a in areas.values()),'unique_communes':sum(bool(a['u']) and not bool(a['s'] or a['i']) for a in areas.values()),'matchable_rules_dedup':sum(len(v) for a in areas.values() for v in a['s'].values()),'uai':len(uai),'directory_found':len(school),'bytes':sum(x['bytes'] for x in idx['parts'].values())+idx['schools']['bytes'],'witnesses':{c:{'unique':areas[c]['u'],'street':areas[c]['s'].get('BOULEVARD CHAVE') or areas[c]['s'].get('ALLEE DES 4 ARPENTS'),'unresolved':areas[c]['i']} for c in ['13036','13205','95218']}}
(ROOT/'proof.json').write_text(json.dumps(proof,indent=2,ensure_ascii=False));print(proof)
