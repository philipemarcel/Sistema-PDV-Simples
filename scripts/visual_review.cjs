const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'pdv-visual-'));
const env={...process.env,NODE_ENV:'test',AUTOMATED_TEST:'1',PDV_TEST_ROOT:temp,DB_PATH:path.join(temp,'pdv.db'),UPLOAD_DIR:path.join(temp,'uploads'),TEST_SCRIPT:path.join(root,'tests','support','visual-review.mjs'),VISUAL_PHASE:process.argv[2]||'after',VISUAL_OUTPUT:path.join(root,'audit_tmp','visual')};
delete env.ELECTRON_RUN_AS_NODE;
try {
  const result=spawnSync(require('electron'),['--disable-gpu','--no-sandbox',root],{cwd:root,env,stdio:'inherit',windowsHide:true,timeout:60000});
  if(result.error)throw result.error;process.exitCode=result.status??1;
} finally {
  const relative=path.relative(os.tmpdir(),temp);
  if(!relative.startsWith('..')&&!path.isAbsolute(relative))fs.rmSync(temp,{recursive:true,force:true});
}
