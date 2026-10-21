const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'pdv-integridade-probes-'));
try {
  const child=spawnSync(require('electron'),['--import',pathToFileURL(path.join(root,'tests/setup.mjs')).href,path.join(__dirname,'integridade-probes-2026-10-20.mjs')],{cwd:root,env:{...process.env,ELECTRON_RUN_AS_NODE:'1',NODE_ENV:'test',PDV_TEST_ROOT:temp},stdio:'inherit',windowsHide:true,timeout:30000});
  if(child.error)throw child.error;process.exitCode=child.status??1;
} finally {const relative=path.relative(os.tmpdir(),temp);if(!relative.startsWith('..')&&!path.isAbsolute(relative)&&path.basename(temp).startsWith('pdv-integridade-probes-'))fs.rmSync(temp,{recursive:true,force:true});}
