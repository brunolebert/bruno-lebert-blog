import urllib.request,urllib.parse,json,concurrent.futures as cf, pathlib
base=pathlib.Path('rpls-reprise'); codes=sorted({x['properties']['code'] for x in json.load(open('dvf-reprise/base/cim-prix-residentiel.json'))['features']}); print('codes',len(codes),flush=True)
def batch(item):
 i,cs=item
 q={'SERVICE':'WFS','VERSION':'2.0.0','REQUEST':'GetFeature','typeNames':'STATISTICALUNITS.IRIS:contours_iris','outputFormat':'application/json','srsName':'EPSG:4326','CQL_FILTER':"code_insee IN ("+','.join("'"+c+"'" for c in cs)+")",'count':10000}
 with urllib.request.urlopen('https://data.geopf.fr/wfs/ows?'+urllib.parse.urlencode(q),timeout=60) as r: d=r.read(); j=json.loads(d)
 assert j['numberMatched']==j['numberReturned']==len(j['features']) and set(f['properties']['code_insee'] for f in j['features'])<=set(cs),(i,j.get('numberMatched'),j.get('numberReturned'))
 (base/f'contours-{i:02}.json').write_bytes(d); print(i,len(cs),len(j['features']),len(d),flush=True)
with cf.ThreadPoolExecutor(3) as pool:list(pool.map(batch,enumerate([codes[i:i+30] for i in range(0,len(codes),30)])))
