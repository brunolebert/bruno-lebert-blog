import ctypes as C,ctypes.util,pathlib,sys
op=sys.argv[1];root=pathlib.Path(__file__).parent;src=root/(op+'.7z');dst=root/(op+'.gpkg')
lib=C.CDLL(ctypes.util.find_library('archive'))
def signature(name,res,*args):
 f=getattr(lib,name);f.restype=res;f.argtypes=list(args);return f
ptr=C.c_void_p;integer=C.c_int;sz=C.c_size_t
new=signature('archive_read_new',ptr);filt=signature('archive_read_support_filter_all',integer,ptr);fmt=signature('archive_read_support_format_7zip',integer,ptr);opn=signature('archive_read_open_filename',integer,ptr,C.c_char_p,sz);nxt=signature('archive_read_next_header',integer,ptr,C.POINTER(ptr));name=signature('archive_entry_pathname',C.c_char_p,ptr);size=signature('archive_entry_size',C.c_int64,ptr);read=signature('archive_read_data',C.c_ssize_t,ptr,ptr,sz);skip=signature('archive_read_data_skip',integer,ptr);err=signature('archive_error_string',C.c_char_p,ptr);free=signature('archive_read_free',integer,ptr)
a=new();filt(a);fmt(a)
def ck(v):
 if v<0:raise RuntimeError(err(a))
 return v
ck(opn(a,str(src).encode(),1048576));entry=ptr();found=False
while True:
 status=nxt(a,C.byref(entry))
 if status==1:break
 ck(status);n=name(entry).decode();s=size(entry);print(n,s,flush=True)
 if n.lower().endswith('.gpkg'):
  assert not found and s>0;found=True;b=C.create_string_buffer(8*1024*1024);total=0
  with dst.open('wb') as out:
   while True:
    c=read(a,b,len(b))
    if c==0:break
    ck(c);out.write(b.raw[:c]);total+=c
  assert total==s
 else:ck(skip(a))
free(a);assert found
