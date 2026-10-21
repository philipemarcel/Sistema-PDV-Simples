import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
const require=createRequire(import.meta.url);
test('relatórios no Electron: conciliação, modais, paginação, datas e exportação completa', {timeout:45000}, async()=>{
  const root=path.resolve('.'), temp=path.join(process.env.PDV_TEST_ROOT,'reports-smoke');
  fs.mkdirSync(temp,{recursive:true});
  const env={...process.env,NODE_ENV:'test',AUTOMATED_TEST:'1',TEST_SCRIPT:path.join(root,'tests','support','reports-smoke.mjs'),DB_PATH:path.join(temp,'pdv.db'),UPLOAD_DIR:path.join(temp,'uploads')};
  delete env.ELECTRON_RUN_AS_NODE;
  const child=spawn(require('electron'),['--disable-gpu','--no-sandbox','--user-data-dir='+path.join(temp,'profile'),root],{cwd:root,env,windowsHide:true});
  let output='';
  child.stdout.on('data',chunk=>output+=chunk);child.stderr.on('data',chunk=>output+=chunk);
  const timer=setTimeout(()=>child.kill(),40000);
  try {
    const code=await new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',resolve);});
    assert.equal(code,0,output);
    assert.match(output,/REPORTS_SMOKE_OK/);
  } finally {clearTimeout(timer);}
});
