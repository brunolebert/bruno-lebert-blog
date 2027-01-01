import urllib.request,pathlib,hashlib,sys
op=sys.argv[1]
url='https://data.arcep.fr/mobile/couvertures_theoriques/2026_T3/Metropole/00_Metropole/2026_T3_couv_Metropole_'+op+'_4G_data.gpkg.7z'
p=pathlib.Path(__file__).parent/(op+'.7z')
with urllib.request.urlopen(url,timeout=180) as r,p.open('wb') as f:
 n=0;h=hashlib.sha256()
 while b:=r.read(1048576):
  n+=len(b);h.update(b);f.write(b)
 print(op,n,h.hexdigest(),r.headers.get('etag'),flush=True)
