import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
const require=createRequire(import.meta.url);
async function runElectron(temp,extra){
  const root=path.resolve('.');fs.mkdirSync(temp,{recursive:true});
  const env={...process.env,NODE_ENV:'test',AUTOMATED_TEST:'1',DB_PATH:path.join(temp,'pdv.db'),UPLOAD_DIR:path.join(temp,'uploads'),...extra};delete env.ELECTRON_RUN_AS_NODE;
  const child=spawn(require('electron'),['--disable-gpu','--no-sandbox',root],{cwd:root,env,windowsHide:true});
  let output='';child.stdout.on('data',chunk=>output+=chunk);child.stderr.on('data',chunk=>output+=chunk);
  const timer=setTimeout(()=>child.kill(),45000);
  try{return {code:await new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',resolve);}),output,pid:child.pid};}finally{clearTimeout(timer);}
}
test('diagnósticos no Electron: falhas, autoria, sigilo, modais e paginação',{timeout:50000},async()=>{
  const result=await runElectron(path.join(process.env.PDV_TEST_ROOT,'diagnostics-ui'),{TEST_SCRIPT:path.resolve('tests/support/diagnostics-smoke.mjs')});
  assert.equal(result.code,0,result.output);assert.match(result.output,/DIAGNOSTICS_SMOKE_OK/);
});
test('falha de inicialização é preservada fora do SQLite antes de abrir a interface',{timeout:50000},async()=>{
  const temp=path.join(process.env.PDV_TEST_ROOT,'diagnostics-startup');fs.mkdirSync(temp,{recursive:true});
  const blocked=path.join(temp,'blocked');fs.writeFileSync(blocked,'arquivo');
  const result=await runElectron(temp,{DB_PATH:path.join(blocked,'pdv.db'),TEST_SCRIPT:''});
  assert.equal(result.code,1,result.output);
  const content=fs.readFileSync(path.join(process.env.PDV_TEST_ROOT,'electron-profile',String(result.pid),'logs','diagnostico.jsonl'),'utf8');
  const last=JSON.parse(content.trim().split('\n').at(-1));assert.equal(last.acao,'PROCESSO_UNCAUGHT_EXCEPTION');assert.ok(last.erro.stack);
});
