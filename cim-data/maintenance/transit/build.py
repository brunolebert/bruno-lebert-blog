"""Pack source-qualified transit stops. No live timetable, no individual data."""
from pathlib import Path
from datetime import date,timedelta,datetime
import csv,zipfile,io,json,collections,math,gzip,hashlib,xml.etree.ElementTree as ET
DAYS=['monday','tuesday','wednesday','thursday','friday','saturday','sunday']
MODE={'bus':1,'tram':2,'metro':4,'rail':8,'ferry':16,'cable':32,'funicular':64,'trolleybus':128,'monorail':256,'autre':512,'coach':1024}
def dt(s):return datetime.strptime(s,'%Y%m%d').date()
def mode(t):
    direct={'0':'tram','1':'metro','2':'rail','3':'bus','4':'ferry','5':'tram','6':'cable','7':'funicular','11':'trolleybus','12':'monorail'}
    return direct.get(t,'coach' if t.isdigit() and 200<=int(t)<=209 else ('bus' if t.isdigit() and 700<=int(t)<=799 else 'autre'))
def unique_map(rows,key,mapper):
    out={}
    for r in rows:
        k=r[key]
        if not k or k in out:raise ValueError('duplicate or empty '+key)
        out[k]=mapper(r)
    return out
def gtfs(p,start,bounds):
    days=[start+timedelta(days=i) for i in range(14)]
    with zipfile.ZipFile(p) as z:
        info=z.infolist()
        if sum(x.file_size for x in info)>450_000_000:raise ValueError('expanded size cap')
        loc={}
        for x in info:
            name=Path(x.filename).name
            if name in loc and name in ('stops.txt','trips.txt','routes.txt','stop_times.txt','calendar.txt','calendar_dates.txt'):raise ValueError('ambiguous GTFS member')
            loc[name]=x
        if not {'stops.txt','trips.txt','routes.txt','stop_times.txt'}<=loc.keys():raise ValueError('missing GTFS files')
        if not {'calendar.txt','calendar_dates.txt'}&loc.keys():raise ValueError('missing GTFS calendar')
        def read(n):
            with z.open(loc[n]) as f:yield from csv.DictReader(io.TextIOWrapper(f,encoding='utf-8-sig',newline=''))
        active=set()
        for row in (read('calendar.txt') if 'calendar.txt' in loc else []):
            a,b=dt(row['start_date']),dt(row['end_date'])
            for d in days:
                if a<=d<=b and row[DAYS[d.weekday()]]=='1':active.add((row['service_id'],d))
        for row in (read('calendar_dates.txt') if 'calendar_dates.txt' in loc else []):
            d=dt(row['date'])
            if d not in days:continue
            k=(row['service_id'],d)
            if row['exception_type']=='1':active.add(k)
            elif row['exception_type']=='2':active.discard(k)
            else:raise ValueError('unknown GTFS exception')
        sv={x[0] for x in active}
        if not sv:raise ValueError('no active service in qualification period')
        routes=unique_map(read('routes.txt'),'route_id',lambda r:(r['route_type'],r['route_short_name'] or r['route_long_name']))
        trips=unique_map((r for r in read('trips.txt') if r['service_id'] in sv),'trip_id',lambda r:r['route_id'])
        if set(trips.values())-routes.keys():raise ValueError('unknown route')
        usage=collections.defaultdict(set);flex_count=0
        for r in read('stop_times.txt'):
            route=trips.get(r['trip_id'])
            if route and not (r.get('pickup_type')=='1' and r.get('drop_off_type')=='1'):
                if not r['stop_id'] and (r.get('location_group_id') or r.get('location_id')):flex_count+=1;continue
                usage[r['stop_id']].add(routes[route])
        stops=unique_map(read('stops.txt'),'stop_id',lambda r:r)
        if set(usage)-stops.keys():raise ValueError('unknown stop reference')
        rows=[];outside=0;w,s,e,n=bounds
        for sid,refs in usage.items():
            r=stops[sid]
            if r.get('location_type') not in ('','0',None):continue
            lat,lon=float(r['stop_lat']),float(r['stop_lon'])
            if not(w<=lon<=e and s<=lat<=n):outside+=1;continue
            rows.append({'id':sid,'name':r['stop_name'],'lat':round(lat,6),'lon':round(lon,6),'modes':sorted(set(mode(t) for t,_ in refs)),'lines':sorted(set(n for _,n in refs if n))})
        return rows,{'valid_from':str(start),'valid_to':str(days[-1]),'active_services':len(sv),'active_trips':len(trips),'source_stops':len(stops),'usable_stops':len(rows),'flex_records_without_point':flex_count,'outside_bounds':outside,'unknown_modes':sorted({t for refs in usage.values() for t,_ in refs if mode(t)=='autre'})}
def lambert93(x,y):
    # IGN Lambert-93 inverse projection, GRS80 ellipsoid; coordinates in degrees.
    n=.7256077650532670;c=11754255.426096;xs=700000;ys=12655612.049876;e=.0818191910428158
    r=math.hypot(x-xs,y-ys);g=math.atan2(x-xs,ys-y);lon=3+math.degrees(g/n);L=-math.log(abs(r/c))/n;phi=2*math.atan(math.exp(L))-math.pi/2
    for _ in range(10):phi=2*math.atan(math.exp(L)*((1+e*math.sin(phi))/(1-e*math.sin(phi)))**(e/2))-math.pi/2
    return round(math.degrees(phi),6),round(lon,6)
def paris(p):
    rows=[];types={'onstreetBus':'bus','railStation':'rail','metroStation':'metro','onstreetTram':'tram','liftStation':'cable'}
    with open(p,encoding='utf-8-sig',newline='') as f:
        for r in csv.DictReader(f,delimiter=';'):
            lat,lon=lambert93(int(r['zdaxepsg2154']),int(r['zdayepsg2154']))
            if not(1<=lon<=4 and 47.8<=lat<=50):raise ValueError('Île-de-France coordinate invalid')
            rows.append({'id':r['zdaid'],'name':r['zdaname'],'lat':lat,'lon':lon,'modes':[types.get(r['zdatype'],'autre')]})
    return rows,{'source_stops':len(rows),'mode':'geographic_reference'}
def lyon(p):
    j=json.loads(Path(p).read_text());rows=[];dates=[]
    if j.get('type')!='FeatureCollection':raise ValueError('invalid GeoJSON')
    for f in j['features']:
        q=f['properties'];lon,lat=f['geometry']['coordinates']
        if f['geometry']['type']!='Point' or not(3<=lon<=6 and 44<=lat<=47):raise ValueError('Lyon coordinate invalid')
        rows.append({'id':str(q['id']),'name':q['nom'],'lat':round(lat,6),'lon':round(lon,6),'modes':[],'lines':sorted(set(x.split(':')[0] for x in (q['desserte'] or '').split(',') if x))});dates.append(q['last_update'])
    return rows,{'source_stops':len(rows),'mode':'geographic_reference','source_date':max(dates)}
def nantes(p):
    rows=[]
    with zipfile.ZipFile(p) as z:
        info=[x for x in z.infolist() if x.filename.lower().endswith('.xml')]
        if len(info)!=1 or info[0].file_size>30_000_000:raise ValueError('ambiguous NeTEx')
        raw=z.read(info[0])
        if b'<!DOCTYPE' in raw.upper() or b'<!ENTITY' in raw.upper():raise ValueError('unexpected XML DTD')
        doc=ET.fromstring(raw);ns={'n':'http://www.netex.org.uk/netex'}
        def get(x,path):return x.findtext(path,namespaces=ns)
        for x in doc.findall('.//n:StopPlace',ns):
            m=get(x,'n:TransportMode');a=get(x,'n:Centroid/n:Location/n:Latitude');b=get(x,'n:Centroid/n:Location/n:Longitude')
            if not(m and a and b):continue
            lat,lon=float(a),float(b)
            if not(-2<=lon<=0 and 46<=lat<=48):raise ValueError('Nantes coordinate invalid')
            rows.append({'id':x.get('id'),'name':get(x,'n:Name'),'lat':round(lat,6),'lon':round(lon,6),'modes':[m]})
    return rows,{'source_stops':len(rows),'mode':'geographic_reference'}
def pack(p,key,desc,day,old):
    kind=desc['kind']
    rows,proof={'gtfs':lambda:gtfs(p,day,desc['bounds']),'paris-ods':lambda:paris(p),'lyon-geojson':lambda:lyon(p),'netex':lambda:nantes(p)}[kind]()
    if not rows or len(rows)<old['rows']*.50 or len(rows)>old['rows']*2:raise ValueError('unexpected stop count; human qualification required')
    if len({r['id'] for r in rows})!=len(rows) or not all(isinstance(r['name'],str) and r['name'].strip() for r in rows):raise ValueError('invalid source identity')
    a=[[r['id'],r['name'],round(r['lat']*1e6),round(r['lon']*1e6),sum(MODE.get(m,512) for m in r['modes']),r.get('lines',[])] for r in rows]
    if any(not isinstance(x,str) or len(x)>=300 for r in a for x in r[5]):raise ValueError('invalid route label')
    body=json.dumps({'schema':'cim-transit-pilot-network-1','source':key,'rows':a},separators=(',',':'),ensure_ascii=False).encode()
    b=gzip.compress(body,mtime=0)
    if len(b)>=2_000_000:raise ValueError('compact size cap')
    meta=dict(old,rows=len(a),bbox_microdegrees=[min(r[3] for r in a),min(r[2] for r in a),max(r[3] for r in a),max(r[2] for r in a)],bytes=len(b),sha256=hashlib.sha256(b).hexdigest(),
              valid_from=proof.get('valid_from'),valid_to=proof.get('valid_to'),qualified_on=str(day),sha256_source=hashlib.sha256(Path(p).read_bytes()).hexdigest())
    return b,meta,proof
