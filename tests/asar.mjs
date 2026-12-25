import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {extractFile} from '@electron/asar';
const root=process.argv[2]||'dist';
for(const rel of ['Xdd ProMax-win32-x64/resources','Xdd ProMax-darwin-arm64/Xdd ProMax.app/Contents/Resources','Xdd ProMax-darwin-x64/Xdd ProMax.app/Contents/Resources']){
 const dir=path.join(root,rel),archive=path.join(dir,'app.asar');
 const entries=fs.readdirSync('app',{recursive:true}).filter(f=>fs.statSync(path.join('app',f)).isFile());
 for(const f of entries){
  const data=f.startsWith('assets'+path.sep)?fs.readFileSync(path.join(dir,'app.asar.unpacked',f)):extractFile(archive,f);
  // Packager removes the npm-only private field from the runtime manifest.
  if(f==='package.json'){
    const expected=JSON.parse(fs.readFileSync('app/package.json'));
    delete expected.private;
    assert.deepEqual(JSON.parse(data),expected);
    continue;
  }
  assert(data.equals(fs.readFileSync(path.join('app',f))),f);
 }
 console.log(archive,entries.length,'matching files');
}
