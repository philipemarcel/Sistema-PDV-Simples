const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'pdv-report-audit-'));
const env={...process.env,NODE_ENV:'test',AUTOMATED_TEST:'1',PDV_TEST_ROOT:temp,DB_PATH:path.join(temp,'pdv.db'),UPLOAD_DIR:path.join(temp,'uploads'),TEST_SCRIPT:path.join(__dirname,'auditoria-calculos-relatorios.mjs')};delete env.ELECTRON_RUN_AS_NODE;
try{const child=spawnSync(require('electron'),['--disable-gpu','--no-sandbox','--user-data-dir='+path.join(temp,'profile'),root],{cwd:root,env,stdio:'inherit',windowsHide:true,timeout:45000});if(child.error)throw child.error;process.exitCode=child.status??1;}
finally{const relative=path.relative(os.tmpdir(),temp);if(!relative.startsWith('..')&&!path.isAbsolute(relative)&&path.basename(temp).startsWith('pdv-report-audit-'))fs.rmSync(temp,{recursive:true,force:true});}
