"""Validate both distribution formats. This checks data integrity, not publisher trust."""
from pathlib import Path
import hashlib, struct, plistlib, sys
sha=lambda b:hashlib.sha256(b).digest()
def check_mach(file,cpu):
    mach=file.read_bytes()
    magic,typ,t2,kind,ncmd=struct.unpack_from('<5I',mach)
    assert cpu==typ and magic==0xfeedfacf,file
    ptr=32
    for _ in range(ncmd):
        cmd,length=struct.unpack_from('<II',mach,ptr)
        if cmd==29:
            sigstart,sigbytes=struct.unpack_from('<II',mach,ptr+8)
            sig=mach[sigstart:sigstart+sigbytes]
        ptr+=length
    magic,length,count=struct.unpack_from('>III',sig)
    assert magic==0xfade0cc0
    blobs={}
    for j in range(count):
        slot,start=struct.unpack_from('>II',sig,12+8*j)
        l=struct.unpack_from('>I',sig,start+4)[0];blobs[slot]=sig[start:start+l]
    cd=blobs[0]
    magic,length,version,flags,start,identity,special,pages,limit,hlen,algorithm,platform,power=struct.unpack_from('>9I4B',cd)
    assert limit==sigstart and hlen==32 and algorithm==2 and flags&2,file
    step=1<<power
    for j in range(pages):
        assert sha(mach[j*step:min(limit,(j+1)*step)])==cd[start+j*hlen:start+(j+1)*hlen],file
    if file.name=='StageCue':
        bundle=file.parent.parent
        info=(bundle/'Info.plist').read_bytes()
        cr=(bundle/'_CodeSignature/CodeResources').read_bytes()
        assert cd[identity:].split(b'\x00')[0].decode()==plistlib.loads(info)['CFBundleIdentifier']
        for j,b in [(1,info),(2,blobs[2]),(3,cr)]:
            assert sha(b)==cd[start-hlen*j:start-hlen*(j-1)]
    return sha(cd)[:20]
def check_mac(folder,cpu):
    base=folder/'StageCue.app'/'Contents'
    signed={}
    for f in base.rglob('*'):
        if f.is_symlink():
            assert f.resolve().exists(),f
        elif f.is_file():
            with f.open('rb') as stream: prefix=stream.read(4)
            if prefix==b'\xcf\xfa\xed\xfe':
                signed[f.resolve()]=check_mach(f,cpu)
    assert len(signed)>8
    count=0
    for r in base.rglob('_CodeSignature/CodeResources'):
        directory=r.parent.parent
        for name,record in plistlib.loads(r.read_bytes())['files2'].items():
            file=directory/name
            if 'hash2' in record:assert sha(file.read_bytes())==record['hash2'],file
            if 'cdhash' in record:
                if file.suffix=='.app':
                    file=file/'Contents'/'MacOS'/file.stem
                elif file.suffix=='.framework':file=file/file.stem
                assert signed[file.resolve()]==record['cdhash'],file
            count+=1
    meta=plistlib.loads((base/'Info.plist').read_bytes())
    assert meta['CFBundleShortVersionString']=='2.7.1'
    assert meta['CFBundleExecutable']=='StageCue'
    assert meta['NSHumanReadableCopyright']=='Copyright (c) 2026 AIeknr'
    for k in ['CFBundleDisplayName','CFBundleName']:assert meta[k]=='响当当ProMax',meta[k]
    assert meta['CFBundleIdentifier']=='studio.stagecue.desktop'
    asar=base/'Resources'/'app.asar'
    b=asar.read_bytes()
    size=struct.unpack_from('<I',b,12)[0]
    assert sha(b[16:16+size]).hex()==meta['ElectronAsarIntegrity']['Resources/app.asar']['hash']
    print(folder.name,'OK',len(signed),'Mach-O executables and libraries,',count,'bundle records')
    return sha(b)
def check_win(folder):
    with (folder/'StageCue.exe').open('rb') as file:
        b=file.read(4096)
        assert b[:2]==b'MZ'
        pe=struct.unpack_from('<I',b,60)[0]
        assert b[pe:pe+6]==b'PE\0\0\x64\x86'
    with (folder/'StageCue.exe').open('rb') as stream:
        import mmap
        with mmap.mmap(stream.fileno(),0,access=mmap.ACCESS_READ) as data:
            for name in ['响当当ProMax','StageCue.exe','2.7.1','Copyright (c) 2026 AIeknr']:
                assert data.find(name.encode('utf-16le'))>=0,name
    for f in ['ffmpeg.dll','resources.pak','chrome_100_percent.pak','icudtl.dat','locales/zh-CN.pak','resources/app.asar.unpacked/assets/Christmas.mp4']:
        assert (folder/f).stat().st_size>1000
    print(folder.name,'OK PE32+ x86-64')
    return sha((folder/'resources'/'app.asar').read_bytes())
if __name__=='__main__':
    d=Path(sys.argv[1] if len(sys.argv)>1 else 'dist')
    common=check_win(d/'StageCue-win32-x64')
    for arch,cpu in [('arm64',0x100000c),('x64',0x1000007)]:
        assert check_mac(d/('StageCue-darwin-'+arch),cpu)==common
    print('Identical packaged application archive',common.hex())
