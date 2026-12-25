import {packager} from '@electron/packager';
import path from 'node:path';
const [platform,arch]=process.argv.slice(2);
if(!['win32','darwin','linux'].includes(platform)) throw Error('choose win32/darwin/linux + x64/arm64');
const options={dir:path.resolve('app'),out:path.resolve('dist'),name:'Xdd ProMax',appVersion:'2.7.0',executableName:'Xdd ProMax',arch,platform,appBundleId:'studio.stagecue.desktop',appCategoryType:'public.app-category.video',electronVersion:'45.8.2',icon:path.resolve('scripts/StageCue'),overwrite:true,prune:false,asar:{unpackDir:'assets'},osxSign:false,osxUniversal:false,quiet:true};
if(process.env.ELECTRON_ZIP_DIR)options.electronZipDir=path.resolve(process.env.ELECTRON_ZIP_DIR);
import {copyFile} from 'node:fs/promises';
const dirs=await packager(options);
await copyFile('LICENSE',path.join(dirs[0],'Xdd-ProMax-LICENSE.txt'));
if(platform==='darwin'){
 await copyFile('build/StagePanel-'+arch+'.node',path.join(dirs[0],'Xdd ProMax.app','Contents','Frameworks','StagePanel.node'));
}
console.log(dirs);
