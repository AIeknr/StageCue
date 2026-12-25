import {packager} from '@electron/packager';
import path from 'node:path';
import {copyFile,readFile,writeFile} from 'node:fs/promises';
import plist from 'plist';

const [platform,arch]=process.argv.slice(2);
if(!['win32','darwin','linux'].includes(platform)||!['x64','arm64'].includes(arch))
 throw Error('choose win32/darwin/linux + x64/arm64');
const {productName,version}=JSON.parse(await readFile('app/package.json','utf8'));
const name='StageCue';
const options={
 dir:path.resolve('app'),out:path.resolve('dist'),name,executableName:name,
 appVersion:version,appCopyright:'Copyright (c) 2026 AIeknr',arch,platform,appBundleId:'studio.stagecue.desktop',
 appCategoryType:'public.app-category.video',electronVersion:'45.8.2',icon:path.resolve('scripts/StageCue'),
 win32metadata:{ProductName:productName,FileDescription:productName,InternalName:name,OriginalFilename:name+'.exe'},
 overwrite:true,prune:false,asar:{unpackDir:'assets'},osxSign:false,osxUniversal:false,quiet:true
};
if(process.env.ELECTRON_ZIP_DIR)options.electronZipDir=path.resolve(process.env.ELECTRON_ZIP_DIR);
const [dir]=await packager(options);
for(const [file,dest] of [
 ['LICENSE','StageCue-LICENSE.txt'],
 ['docs/StageCue-Guide.txt','StageCue-Guide.txt'],
 ['docs/StageCue-Markers.csv','StageCue-Markers.csv'],
 ['app/vendor/Mediabunny-LICENSE','Mediabunny-LICENSE'],
 ['native/headers/LICENSE','Node-API-Headers-LICENSE']
])await copyFile(file,path.join(dir,dest));
if(platform==='darwin'){
 const contents=path.join(dir,name+'.app','Contents');
 await copyFile('build/StagePanel-'+arch+'.node',path.join(contents,'Frameworks','StagePanel.node'));
 // Set the user-facing name before signing, leaving the bundle path and binary in ASCII.
 const file=path.join(contents,'Info.plist'),info=plist.parse(await readFile(file,'utf8'));
 info.CFBundleDisplayName=info.CFBundleName=productName;
 await writeFile(file,plist.build(info));
}
console.log(dir);
