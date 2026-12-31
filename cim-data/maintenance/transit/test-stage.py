from datetime import date
from pathlib import Path
import tempfile,zipfile
from build import pack,mode,lambert93
from stage import due,metadata,signature,allowed
old={'basis':'planning_14_days','qualified_on':'2026-12-31','valid_from':'2026-12-31','valid_to':'2027-01-13','source_version':'2026-12-30T00:00:00+00:00','rows':2}
new={'version':'2027-01-02T00:00:00+00:00'}
assert not due(old,new,date(2027,1,3))
assert due(old,new,date(2027,1,7))
assert not due(old,{'version':old['source_version']},date(2027,1,9))
assert due(old,{'version':old['source_version']},date(2027,1,10))
assert due(old,{'version':old['source_version']},date(2027,1,14))
geo=dict(old,basis='geographic_reference',valid_from=None,valid_to=None)
assert not due(geo,new,date(2027,1,6))
assert due(geo,new,date(2027,1,7))
assert due(geo,{'version':old['source_version']},date(2027,1,14))
def fails(fn):
    try:fn()
    except (ValueError,AssertionError,KeyError):return
    raise AssertionError('unsafe condition accepted')
fails(lambda:due(old,{'version':'2026-12-01T00:00:00+00:00'},date(2027,1,7)))
assert mode('200')=='coach' and mode('700')=='bus' and mode('401')=='autre'
lat,lon=lambert93(700000,6600000);assert abs(lat-46.5)<.00001 and abs(lon-3)<.00001
assert allowed('https://transport.data.gouv.fr/api/datasets',{'transport.data.gouv.fr'})
assert not allowed('https://transport.data.gouv.fr.evil/a',{'transport.data.gouv.fr'})
assert not allowed('http://transport.data.gouv.fr/a',{'transport.data.gouv.fr'})
desc={'kind':'gtfs','resource_id':42,'dataset':'dataset','producer_id':'producer','licence':'lov2','resource_uuid':'uid','format':'GTFS','download_host':'public.example','bounds':[-7,40,10,53]}
r={'id':42,'datagouv_id':'uid','format':'GTFS','is_available':True,'original_url':'https://public.example/file.zip','url':'https://transport.data.gouv.fr/resources/42/download','updated':'2026-12-30T00:00:00+00:00'}
pan=[{'datagouv_id':'dataset','publisher':{'id':'producer'},'licence':'lov2','resources':[r]}]
assert metadata(desc,pan)['version']==r['updated'];fails(lambda:metadata(dict(desc,licence='unknown'),pan))
fails(lambda:metadata(desc,[dict(pan[0],resources=[dict(r,is_available=False)])]))
assert signature([{'key':'rtm'}],date(2027,1,1))!=signature([{'key':'rtm'}],date(2027,1,2))
files={
'stops.txt':'stop_id,stop_name,stop_lat,stop_lon,location_type\na,A,43.0,5.0,0\nb,B,43.1,5.1,0\nc,C,43.1,5.2,0\n',
'routes.txt':'route_id,route_type,route_short_name,route_long_name\nr,3,7,Bus\n',
'trips.txt':'route_id,service_id,trip_id\nr,s,t\nr,never,t2\n',
'calendar.txt':'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\ns,1,1,1,1,1,1,1,20261231,20270113\nnever,0,0,0,0,0,0,0,20261231,20270113\n',
'calendar_dates.txt':'service_id,date,exception_type\ns,20261231,2\ns,20270101,1\n',
'stop_times.txt':'trip_id,stop_id,pickup_type,drop_off_type,location_group_id\nt,a,0,0,\nt,b,0,0,\nt,,2,2,flex\nt2,c,0,0,\n'}
with tempfile.TemporaryDirectory() as td:
    p=Path(td)/'test.zip'
    with zipfile.ZipFile(p,'w') as z:
        for k,v in files.items():z.writestr(k,v)
    b,m,pr=pack(p,'test',desc,date(2026,12,31),old);assert m['rows']==2 and pr['flex_records_without_point']==1 and m['valid_to']=='2027-01-13'
    fails(lambda:pack(p,'test',desc,date(2027,2,1),old))
print('PASS transports : garde-fous date, source, licences, calendrier, Flex, projection Lambert et absence de service')
