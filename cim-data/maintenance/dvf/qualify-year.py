from pathlib import Path
import pandas as pd,numpy as np,sys,json,hashlib,time
f=Path(sys.argv[1]);t=time.time();Path('year').mkdir(exist_ok=True)
nav=json.load(open('base/runtime/territoires-navigation.json'))['territoires']
codes={r['code'] for r in nav}|{'13055','69123','75056'}
cols=['id_mutation','date_mutation','nature_mutation','valeur_fonciere','code_commune','id_parcelle','code_type_local','type_local','surface_reelle_bati','nombre_pieces_principales','adresse_numero','adresse_suffixe','adresse_code_voie']
localkey=['id_mutation','id_parcelle','type_local','surface_reelle_bati','nombre_pieces_principales','adresse_numero','adresse_suffixe','adresse_code_voie']
x=pd.read_csv(f,usecols=cols,dtype={k:'string[pyarrow]' for k in cols if k not in ['valeur_fonciere','surface_reelle_bati']},low_memory=False)
x=x[x.nature_mutation.isin(['Vente',"Vente en l'état futur d'achèvement",'Vente en l’état futur d’achèvement','Adjudication'])]
x=x[x.code_type_local.isin(['1','2','4'])].drop_duplicates(subset=localkey)
x=x[~x.duplicated(['id_mutation'],keep=False)].copy()
x['p']=x.valeur_fonciere/x.surface_reelle_bati
x=x[x.p.between(0.0000001,100000)&x.type_local.isin(['Maison','Appartement'])&x.code_commune.isin(codes)].copy()
x['m']=x.date_mutation.str.slice(0,7)
a={('|'.join((code,kind,month))):z.p.to_numpy(dtype=float) for (code,kind,month),z in x.groupby(['code_commune','type_local','m'],sort=False)}
np.savez_compressed('year/'+f.name+'.npz',**a)
j={'file':f.name,'source_sha256':hashlib.file_digest(f.open('rb'),'sha256').hexdigest(),'qualified':len(x),'groups':len(a)}
Path('year/'+f.name+'.json').write_text(json.dumps(j))
print(j,'seconds',round(time.time()-t,1),flush=True)
