import sys,os,zipfile,struct,stat,hashlib,plistlib,json,subprocess
from pathlib import Path
import fitz
from PIL import Image
from io import BytesIO

root=Path(__file__).resolve().parents[2]
src=Path(__file__).resolve().parent
d,win,mac,out=map(Path,sys.argv[1:5])
out.mkdir(exist_ok=True,parents=True)
doc=fitz.open(root/'frontend/public/favicon.svg')
page=doc[0]
def png(size):
    return page.get_pixmap(matrix=fitz.Matrix(size/page.rect.width,size/page.rect.height),alpha=True).tobytes('png')
icon=png(256)
checks=json.loads((d/'checksums.json').read_text('utf-8-sig'))
def electron(platform):
    f=d/('electron-v42.11.14-'+platform+'.zip')
    assert hashlib.sha256(f.read_bytes()).hexdigest()==checks[f.name]
    return zipfile.ZipFile(f)
def put(name,data,mode=0o100644):
    info=zipfile.ZipInfo(name)
    info.create_system=3
    info.external_attr=mode<<16
    z.writestr(info,data,compress_type=zipfile.ZIP_DEFLATED,compresslevel=1)
def resources(prefix,source,base):
    put(prefix+'app/package.json',json.dumps(dict(name='artinx-soul',productName='ARTINX-Soul',version='0.8.0',main='main.cjs')))
    put(prefix+'app/icon.png',icon)
    for name in ['main.cjs','start.html']:
        put(prefix+'app/'+name,(src/name).read_bytes())
    game=prefix+'game/'
    with zipfile.ZipFile(source) as inp:
        for i in inp.infolist():
            if not i.filename.startswith(base) or i.is_dir():continue
            name=i.filename[len(base):]
            if name in ['rmuc_arena/local_hosting.py','scripts/play_client.py']:
                put(game+name,(root/name).read_bytes())
            elif name.startswith(('runtime/','config/','examples/','rmuc_arena/','frontend/dist/')) or name in ['scripts/server.crt','scripts/cloud-address.txt','scripts/play_cloud.py','room.artinx','simulation/target/release/rmuc-sim.exe','LICENSE','THIRD_PARTY_NOTICES.md','uv.lock']:
                put(game+name,inp.read(i),i.external_attr>>16 if source==mac else 0o100644)
    put(game+'scripts/desktop_server.py',(src/'desktop_server.py').read_bytes())
    for f in (d/'menu').rglob('*'):
        if f.is_file():put(game+'frontend/menu/'+f.relative_to(d/'menu').as_posix(),f.read_bytes())
    assert all(game+n in z.NameToInfo for n in ['room.artinx','scripts/play_client.py','rmuc_arena/desktop_relay.py','rmuc_arena/cloud_relay.py','frontend/dist/index.html','frontend/menu/index.html'])
def fat(x,a):
    pos=16384
    second=(pos+len(x)+16383)&~16383
    header=struct.pack('>II',0xcafebabe,2)
    for data,offset,cpu in [(x,pos,0x1000007),(a,second,0x100000c)]:
        magic,c,sub=struct.unpack_from('<III',data)
        assert magic==0xfeedfacf and c==cpu
        header+=struct.pack('>IIIII',c,sub,offset,len(data),14)
    return header.ljust(pos,b'\0')+x+b'\0'*(second-pos-len(x))+a
if sys.argv[5]=='win':
    assert hashlib.sha256(win.read_bytes()).hexdigest()=='816c9c01d2e6c916c5e83e2cfc5b885b32834a195356e691fb44e5485b5bd50e'
    archive=d/'Game.zip'
    with zipfile.ZipFile(archive,'w') as z,electron('win32-x64') as e:
        for i in e.infolist():
            if not i.is_dir() and i.filename!='resources/default_app.asar':
                put('ARTINX-Soul.exe' if i.filename=='electron.exe' else i.filename,e.read(i))
        resources('resources/',win,'ARTINX-Soul/')
    h=hashlib.sha256(archive.read_bytes()).hexdigest()
    (d/'Payload.cs').write_text('static class Payload {public const string Hash="'+h+'";}')
    Image.open(BytesIO(icon)).save(d/'app.ico')
    compiler=Path(os.environ['WINDIR'])/'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
    dest=out/'ARTINX-Soul-Windows.exe'
    subprocess.run([str(compiler),'/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001','/win32icon:app.ico','/r:System.IO.Compression.dll','/resource:Game.zip,Game.zip','/out:'+str(dest),'Payload.cs',str(src/'Launcher.cs')],cwd=d,check=True)
else:
    assert hashlib.sha256(mac.read_bytes()).hexdigest()=='b17158d84c3f7e16e8598e05146a95a6a9c595048e2eadad3f80e91e59b70809'
    dest=out/'ARTINX-Soul-Mac.app.zip'
    pre='ARTINX-Soul.app/Contents/'
    with zipfile.ZipFile(dest,'w') as z,electron('darwin-x64') as x,electron('darwin-arm64') as a:
        for f in sorted(set(x.namelist())|set(a.namelist())):
            if f.endswith('/') or f.endswith('/default_app.asar'):continue
            inp=x if f in x.NameToInfo else a
            name=f.removeprefix('Electron.app/Contents/') if f.startswith('Electron.app/') else 'Resources/'+f
            b=inp.read(f)
            if f in x.NameToInfo and f in a.NameToInfo and x.getinfo(f).CRC!=a.getinfo(f).CRC:
                b=fat(b,a.read(f))
            if name=='Info.plist':
                p=plistlib.loads(b)
                p.pop('ElectronAsarIntegrity',None)
                p.update(CFBundleName='ARTINX-Soul',CFBundleDisplayName='ARTINX-Soul',CFBundleIdentifier='org.artinx.soul',CFBundleShortVersionString='0.8.0',CFBundleVersion='1',NSLocalNetworkUsageDescription='发现和加入本地 ARTINX-Soul 房间或主持对局。')
                b=plistlib.dumps(p)
            if name=='Resources/electron.icns':
                Image.open(BytesIO(png(1024))).save(d/'app.icns')
                b=(d/'app.icns').read_bytes()
            put(pre+name,b,inp.getinfo(f).external_attr>>16)
        resources(pre+'Resources/',mac,'ARTINX-Soul-Mac/game/')
print(dest,dest.stat().st_size,hashlib.sha256(dest.read_bytes()).hexdigest())
