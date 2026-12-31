import openpyxl,csv,json,math,hashlib,collections,re,pathlib
from decimal import Decimal
P=pathlib.Path(__file__).parent
OUTPUT=P/'candidate'
OUTPUT.mkdir(exist_ok=True)
def write(path,o):
    path.write_text(json.dumps(o,separators=(',',':'),ensure_ascii=False,allow_nan=False)+'\n')
def rows(name):
    w=openpyxl.load_workbook(P/name,read_only=True,data_only=True)
    for level in ['COM','ARM']:
        it=w[level].iter_rows(values_only=True)
        headers=next(it)
        assert headers[:2]==('Code géographique','Libellé géographique')
        for row in it:
            code,label=row[:2]
            assert isinstance(code,str) and re.fullmatch(r'[0-9A-Z]{5}',code) and label
            yield level,code,label,headers[2:],row[2:]
    w.close()
def n(x):
    assert isinstance(x,(int,float)) and math.isfinite(x) and x>=0,x
    return x
# The 100+ group uses age 100; mean is a conservative approximation in completed years.
records={}
groups=[(0,14),(15,29),(30,44),(45,59),(60,74),(75,100)]
for level,code,label,headers,values in rows('TD_POP1_2023.xlsx'):
    assert len(headers)==202 and len(values)==202
    ages=[int(re.search(r'\n(\d+) an',h)[1]) for h in headers]
    assert ages==list(range(101))*2
    vals=[n(x) for x in values]
    agecounts=[vals[i]+vals[101+i] for i in range(101)]
    total=math.fsum(agecounts)
    bands=[math.fsum(agecounts[a:b+1]) for a,b in groups]
    assert abs(sum(bands)-total)<0.001
    key=(level,code)
    assert key not in records
    records[key]={'n':total,'age':None if total<200 else round(math.fsum(i*x for i,x in enumerate(agecounts))/total,1),
                  'bands':None if total<200 else [round(100*x/total,1) for x in bands],
                  'age100plus':round(agecounts[-1],2), 'pcs':None,'income':None}
print('age rows',len(records),flush=True)
pcs_groups=['Agriculteurs','Artisans, commerçants et chefs d’entreprise','Cadres et professions intellectuelles supérieures','Professions intermédiaires','Employés','Ouvriers','Retraités','Autres inactifs']
seen=set()
for level,code,label,headers,values in rows('TD_POP6_2023.xlsx'):
    key=(level,code)
    assert key in records and key not in seen;seen.add(key)
    assert len(headers)==176
    g=collections.defaultdict(list)
    for h,v in zip(headers,values):
        sex,age,grp=h.split('\n'); assert sex in ('Homme','Femme') and grp in pcs_groups
        g[grp].append(n(v))
    assert set(g)==set(pcs_groups) and all(len(a)==22 for a in g.values())
    sums=[math.fsum(g[k]) for k in pcs_groups]; denom=math.fsum(sums)
    if records[key]['n']>=2000 and denom>=200:
        records[key]['pcs']=[round(100*v/denom,1) if v>=200 else None for v in sums]
        records[key]['pcs_population_15plus']=round(denom)
assert seen==set(records)
print('pcs rows',sum(v['pcs'] is not None for v in records.values()),flush=True)
income_seen=set();conf=collections.Counter()
with (P/'DS_FILOSOFI_CC_2023_data.csv').open(encoding='utf-8-sig',newline='') as f:
    for row in csv.DictReader(f,delimiter=';'):
        if row['GEO_OBJECT'] not in ('COM','ARM') or row['FILOSOFI_MEASURE']!='MED_SL':continue
        key=(row['GEO_OBJECT'],row['GEO'])
        assert key not in income_seen;income_seen.add(key)
        assert row['TIME_PERIOD']=='2023' and row['UNIT_MULT']=='0' and row['UNIT_MEASURE']=='EUR_YR'
        if key not in records:
            conf['not_in_rp']+=1;continue
        if row['CONF_STATUS']=='F' and row['OBS_STATUS']=='A' and row['OBS_VALUE']:
            value=float(row['OBS_VALUE']);assert math.isfinite(value) and value>=0
            records[key]['income']=int(value) if value.is_integer() else value
        else:conf[(row['CONF_STATUS'],row['OBS_STATUS'])]+=1
print('income',sum(v['income'] is not None for v in records.values()),'masked',conf,flush=True)
# Compact departmental shards, no individual data nor coordinates.
by=collections.defaultdict(dict)
for (level,code),r in records.items():
    dep=code[:3] if code.startswith(('97','98')) else code[:2]
    by[dep][code]=[round(r['n']),r['age'],r['bands'],r.get('pcs_population_15plus'),r['pcs'],r['income']]
for dep,rec in sorted(by.items()):
    write(OUTPUT/f'{dep}.json',rec)
source={f:hashlib.sha256((P/f).read_bytes()).hexdigest() for f in ('pop1.zip','pop6.zip','filosofi.zip')}
index={'schema':1,'edition':'2023','geography':'2026-01-01','sources':{'population':'https://www.insee.fr/fr/statistiques/9006235','income':'https://www.insee.fr/fr/statistiques/8984752'},'source_sha256':source,'source_license':'Licence ouverte Etalab 2.0 (Insee)','columns':['population','age_moyen_approx','tranches_age_pct','population_15plus_pcs','pcs_pct','niveau_vie_median_eur_annuel_uc'],'age_groups':['0–14','15–29','30–44','45–59','60–74','75+'],'pcs_groups':pcs_groups,'age_note':'Moyenne approximative des âges révolus, pondérée par effectifs, 100 ans ou plus comptés 100. Non diffusée ici si population <200.','pcs_note':'Part des 15 ans ou plus, exploitation complémentaire RP2023. Non affichée pour les territoires <2000 habitants et effectifs de catégorie <200. Les parts masquées ne valent pas zéro.','income_note':'Niveau de vie médian annuel par unité de consommation, Filosofi 2 2023 ; données confidentielles/absentes non affichées, rupture de série avec 2012–2021.','territories':len(records),'published_age':sum(r['age'] is not None for r in records.values()),'published_pcs':sum(r['pcs'] is not None for r in records.values()),'published_income':sum(r['income'] is not None for r in records.values()),'shards':{dep:{'records':len(rec),'sha256':hashlib.sha256((OUTPUT/f'{dep}.json').read_bytes()).hexdigest()} for dep,rec in sorted(by.items())}}
write(OUTPUT/'index.json',index)
print(json.dumps({k:v for k,v in index.items() if k!='shards'},ensure_ascii=False),flush=True)
