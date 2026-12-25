"""Build the three desktop ZIPs and their checksum list from the verified dist folders."""
import sys, os, json, stat, zipfile, hashlib
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

version=json.loads(Path('app/package.json').read_text(encoding='utf-8'))['version']
root=Path(sys.argv[1]) if len(sys.argv)>1 else Path('dist/archives')
target=[('win32-x64','Windows-x64'),('darwin-arm64','macOS-AppleSilicon'),('darwin-x64','macOS-Intel')]

def put(z,f,name):
    if f.is_symlink():
        zi=zipfile.ZipInfo(name)
        zi.create_system=3
        zi.external_attr=f.lstat().st_mode<<16
        z.writestr(zi,os.readlink(f).encode())
    else:
        z.write(f,name)

def archive(spec):
    arch,suffix=spec
    folder=Path('dist')/('StageCue-'+arch)
    dest=root/f'StageCue-{version}-{suffix}.zip'
    win=arch=='win32-x64'
    prefix=folder.name+'/' if win else ''
    exe='StageCue.exe' if win else 'StageCue.app/Contents/MacOS/StageCue'
    assert (folder/exe).is_file()
    tmp=dest.with_suffix('.zip.tmp')
    with zipfile.ZipFile(tmp,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=5) as z:
        for f in sorted(folder.rglob('*')):
            put(z,f,prefix+f.relative_to(folder).as_posix())
    with zipfile.ZipFile(tmp) as z:
        assert not z.testzip()
        assert len(z.namelist())==len(set(z.namelist()))
        assert not any('Xdd ProMax' in name for name in z.namelist())
        assert prefix+exe in z.namelist()
        if not win:
            assert z.getinfo(exe).external_attr>>16 & 0o111
            assert any(stat.S_ISLNK(i.external_attr>>16) for i in z.infolist())
            assert 'StageCue.app/Contents/Frameworks/StagePanel.node' in z.namelist()
        for name,origin in [('StageCue-LICENSE.txt','LICENSE'),('StageCue-Guide.txt','docs/StageCue-Guide.txt'),
                            ('StageCue-Markers.csv','docs/StageCue-Markers.csv'),('Mediabunny-LICENSE','app/vendor/Mediabunny-LICENSE'),
                            ('Node-API-Headers-LICENSE','native/headers/LICENSE')]:
            assert z.read(prefix+name)==Path(origin).read_bytes(),name
        asar=('resources/' if win else 'StageCue.app/Contents/Resources/')+'app.asar'
        assert z.read(prefix+asar)==(folder/asar).read_bytes()
    tmp.replace(dest)
    with dest.open('rb') as f:
        digest=hashlib.file_digest(f,'sha256').hexdigest()
    print(dest.name,dest.stat().st_size,digest,flush=True)
    return digest+'  '+dest.name

if __name__=='__main__':
    root.mkdir(parents=True,exist_ok=True)
    with ThreadPoolExecutor(3) as pool:
        sums='\n'.join(pool.map(archive,target))+'\n'
    for p in [root/'SHA256SUMS.txt',Path('docs/SHA256SUMS.txt')]:
        p.write_bytes(sums.encode('ascii'))
