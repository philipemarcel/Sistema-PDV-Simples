const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{spawnSync}=require('node:child_process');
const html=fs.readFileSync('public/index.html','utf8'),preload=fs.readFileSync('preload.cjs','utf8'),main=fs.readFileSync('main.js','utf8');
const invokes=[...preload.matchAll(/ipcRenderer\.invoke\(['"]([^'"]+)/g)].map(match=>match[1]);
const handlers=[...main.matchAll(/(?:ipcMain\.handle|handleIpc)\(['"]([^'"]+)/g)].map(match=>match[1]);
const files=['main.js','preload.cjs','preload.js'];
function walk(folder){for(const item of fs.readdirSync(folder,{withFileTypes:true})){const name=path.join(folder,item.name);if(item.isDirectory())walk(name);else if(/\.(?:js|cjs|mjs)$/.test(name))files.push(name);}}
walk('src');walk('scripts');for(const file of fs.readdirSync('public'))if(/\.js$/.test(file))files.push(path.join('public',file));
const syntaxErrors=[];for(const file of files){const result=spawnSync(process.execPath,['--check',file],{encoding:'utf8',windowsHide:true});if(result.status!==0)syntaxErrors.push({file,error:result.stderr});}
let inlineScripts=0;for(const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){if(/\bsrc=/.test(match[1])||!match[2].trim())continue;inlineScripts++;try{new vm.Script(match[2]);}catch(error){syntaxErrors.push({file:'public/index.html script '+inlineScripts,error:error.message});}}
const missingAssets=[];for(const match of html.matchAll(/<(?:script|link)\b[^>]*(?:src|href)=["']([^"']+)["']/gi)){const ref=match[1];if(/^(?:https?:|data:|media:|#)/.test(ref))continue;if(!fs.existsSync(path.resolve('public',ref)))missingAssets.push(ref);}
const output={checkedFiles:files.length,inlineScripts,syntaxErrors,ipcInvokes:invokes.length,ipcHandlers:handlers.length,missingIpcHandlers:invokes.filter(channel=>!handlers.includes(channel)),duplicateIpcHandlers:handlers.filter((channel,index)=>handlers.indexOf(channel)!==index),missingAssets};
fs.writeFileSync('audit_tmp/logs-correcao-estatica.json',JSON.stringify(output,null,2));console.log(JSON.stringify(output,null,2));
