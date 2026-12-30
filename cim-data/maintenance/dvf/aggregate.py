from pathlib import Path
import pandas as pd,numpy as np,collections,json,os,hashlib,gc,time

nav=json.load(open('base/runtime/territoires-navigation.json'))['territoires']
territories={r['code']:r['commune'] for r in nav}
parents={'13055':('Marseille',[c for c in territories if c.startswith('132') and 1<=int(c[-2:])<=16]),'69123':('Lyon',[c for c in territories if c.startswith('6938') and 1<=int(c[-1])<=9]),'75056':('Paris',[c for c in territories if c.startswith('751') and 1<=int(c[-2:])<=20])}
terr={**territories,**{k:v[0] for k,v in parents.items()}}; codes=set(terr)
child={c:k for k,(_,cs) in parents.items() for c in cs}
cols=['id_mutation','date_mutation','nature_mutation','valeur_fonciere','code_commune','id_parcelle','code_type_local','type_local','surface_reelle_bati','nombre_pieces_principales','adresse_numero','adresse_suffixe','adresse_code_voie']
localkey=['id_mutation','id_parcelle','type_local','surface_reelle_bati','nombre_pieces_principales','adresse_numero','adresse_suffixe','adresse_code_voie']
allrows=collections.defaultdict(list);monthly=collections.defaultdict(list);sources={}
for f in sorted(Path('year').glob('*.npz')):
 meta=json.load(open(str(f).replace('.npz','.json')));sources[meta['file']]=meta['source_sha256']
 with np.load(f) as z:
  for key in z.files:
   code,kind,month=key.split('|');p=z[key];monthly[(code,kind,month)].append(p)
   for dest in [code,child.get(code)]:
    if dest:
     year=month[:4];sem=year+'_S'+('1' if int(month[-2:])<=6 else '2')
     allrows[(dest,kind,year)].append(p);allrows[(dest,kind,sem)].append(p);allrows[(dest,kind,'5 ans')].append(p)
def stat(arr,threshold=30):
 if not arr:return {'n':0,'mediane':None,'moyenne':None,'q1':None,'q3':None}
 v=np.concatenate(arr);n=len(v)
 if n<threshold:return {'n':n,'mediane':None,'moyenne':None,'q1':None,'q3':None}
 return {'n':n,'mediane':round(float(np.median(v)),2),'moyenne':round(float(np.mean(v)),2),'q1':round(float(np.quantile(v,.25)),2),'q3':round(float(np.quantile(v,.75)),2)}
# Compare official monthly rows, no threshold for validation metrics; never expose granular values publicly.
official=pd.read_csv('stats_dvf.csv',usecols=['code_geo','annee_mois','echelle_geo','nb_ventes_maison','nb_ventes_appartement','med_prix_m2_maison','med_prix_m2_appartement','moy_prix_m2_maison','moy_prix_m2_appartement'],dtype={'code_geo':str},low_memory=False)
official=official[official.code_geo.isin(codes)&(official.echelle_geo=='commune')&(~official.code_geo.isin(parents))]
dif=[];med=[];means=[];weighted={}
for _,r in official.iterrows():
 for kind in ['Maison','Appartement']:
  k=kind.lower();n=r['nb_ventes_'+k]
  if pd.isna(n):continue
  arr=monthly.get((r.code_geo,kind,r.annee_mois),[])
  s=stat(arr,threshold=1);delta=s['n']-n;dif.append(delta)
  if pd.notna(r['med_prix_m2_'+k]) and s['mediane'] is not None:med.append(abs(round(s['mediane'])-r['med_prix_m2_'+k]))
  if pd.notna(r['moy_prix_m2_'+k]) and s['moyenne'] is not None:means.append(abs(round(s['moyenne'])-r['moy_prix_m2_'+k]))
validation={'monthly_pairs':len(dif),'count_equal':sum(v==0 for v in dif),'count_abs_error_mean':float(np.mean(np.abs(dif))),'count_abs_error_max':float(np.max(np.abs(dif))),'median_abs_error_mean_eur_m2':float(np.mean(med)),'mean_abs_error_mean_eur_m2':float(np.mean(means))}
periods=['2021_S2','2022_S1','2022_S2','2022','2023_S1','2023_S2','2023','2024_S1','2024_S2','2024','2025_S1','2025_S2','2025','2026_S1','5 ans']
markets={}
for code in terr:
 # Official DVF excludes Alsace, Moselle and Mayotte; do not generate fake 0 observations
 if code.startswith(('67','68','57','976')):continue
 if not any((code,k,'5 ans') in allrows for k in ['Maison','Appartement']):continue
 markets[code]={k:{p:stat(allrows.get((code,k,p),[])) for p in periods} for k in ['Maison','Appartement']}
provenance={'schema':'cim-dvf-territorial-20261230-v1','edition':'DVF édition octobre 2026','period':'2021-07-01/2026-06-30','method':'CIM Data : mutations Vente, VEFA et Adjudication ; dépendances écartées du décompte des locaux ; dédoublonnage des signatures locales (parcelle, type, surface, pièces, adresse) ; une seule signature non-dépendance par mutation ; valeur foncière / surface réelle bâtie ; 0 < prix/m² ≤ 100 000 ; seuil 30, quartiles et moyenne sur mêmes observations. Pas un résultat officiel exact, différences de dédoublonnage possibles. Arrondissements agrégés par mutation pour les trois villes parentes.','source':'https://www.data.gouv.fr/datasets/demandes-de-valeurs-foncieres-geolocalisees','validation_source':'https://www.data.gouv.fr/datasets/statistiques-dvf','source_sha256':sources,'validation':validation,'coverage':{'requested':len(terr),'with_observations':len(markets),'unavailable_by_law':[c for c in terr if c.startswith(('67','68','57','976'))],'without_observations':[c for c in terr if c not in markets and not c.startswith(('67','68','57','976'))]},'limits':'Les mutations où plusieurs locaux présentent la même signature peuvent être indiscernables ; prix signés hors estimation individuelle ; millésimes mis à jour en octobre 2026, 2026 S1 non extrapolé.'}
out=Path('result/cim-data');out.mkdir(parents=True,exist_ok=True)
(out/'MARCHES_DVF_2021_2026.json').write_text(json.dumps(markets,ensure_ascii=False,separators=(',',':')))
(out/'MARCHES_DVF_METHODE_20261230.json').write_text(json.dumps(provenance,ensure_ascii=False,separators=(',',':')))
print(json.dumps(provenance,ensure_ascii=False),flush=True)
for c in ['13205','13055','33063','44109','75056','75101','31555','06029','13036','74056','69123','69383','97411','67482']:
 print(c,terr.get(c),{k:m['2026_S1'] for k,m in markets.get(c,{}).items()})
