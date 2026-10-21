const {spawnSync}=require('node:child_process');
const path=require('node:path');
const result=spawnSync(require('electron'),[path.join(__dirname,'verify-patch-personalization.cjs')],{cwd:path.resolve(__dirname,'..'),env:{...process.env,ELECTRON_RUN_AS_NODE:'1'},stdio:'inherit',windowsHide:true,timeout:180000});
if(result.error)throw result.error;
process.exitCode=result.status??1;
