import fs from 'node:fs';
import assert from 'node:assert/strict';
import {getDatabase} from '../src/config/database.js';
import {seedUsers} from '../src/db/seed.js';
import {SystemManagerService} from '../src/services/systemManagerService.js';
import {ReportService} from '../src/services/reportService.js';
import {AuthService} from '../src/services/authService.js';

export async function runTests(win) {
  assert.equal(process.env.AUTOMATED_TEST,'1');
  const db=getDatabase();seedUsers(db);
  const svc=new SystemManagerService(db),observations=[];
  const count=()=>db.prepare('SELECT count(*) n FROM auditoria_logs').get().n;
  const last=()=>db.prepare('SELECT * FROM auditoria_logs ORDER BY id DESC LIMIT 1').get();
  const parsed=()=>JSON.parse(last().detalhes);
  const observe=(name,data)=>observations.push({name,...data});
  const ui=code=>win.webContents.executeJavaScript(code);
  const wait=()=>new Promise(resolve=>setTimeout(resolve,250));
  const userId=db.prepare("SELECT id FROM usuarios WHERE username='admin'").get().id;

  const base=new TypeError('AUDIT_VALID: falha controlada');base.code='AUDIT_CODE';
  svc.logEvent({nivel:'ERRO',modulo:'PDV',acao:'AUDIT_VALID',erro:base,contexto:{venda_id:123,senha:'FICTICIO',nested:{token:'FICTICIO'}},usuarioId:userId});
  const valid=parsed();
  assert.ok(valid.erro.stack);assert.equal(valid.erro.code,'AUDIT_CODE');assert.equal(valid.contexto.senha,'[PROTEGIDO]');
  observe('registro estruturado normal',{stack:!!valid.erro.stack,code:valid.erro.code,user:last().usuario_id,context:valid.contexto.venda_id,passwordProtected:valid.contexto.senha==='[PROTEGIDO]',nestedTokenProtected:valid.contexto.nested.token==='[PROTEGIDO]',environmentFields:Object.keys(valid.ambiente)});

  const secretContext={senhaAdminAtual:'FICTICIO',senha_admin:'FICTICIO',senha_hash:'FICTICIO',access_token:'FICTICIO',authorization:'FICTICIO'};
  svc.logEvent({acao:'AUDIT_SECRET_KEYS',contexto:secretContext});
  observe('campos sensíveis alternativos',{unprotectedKeys:Object.keys(secretContext).filter(key=>parsed().contexto[key]==='FICTICIO')});
  svc.logEvent({acao:'AUDIT_ERROR_SECRET',mensagem:'senha=FICTICIO',erro:{message:'token=FICTICIO',token:'FICTICIO'},contexto:{texto:'password=FICTICIO'}});
  observe('segredos fora de chaves reconhecidas',{messageContainsSecret:parsed().mensagem.includes('FICTICIO'),errorTokenUnprotected:parsed().erro.token==='FICTICIO',freeTextUnprotected:parsed().contexto.texto.includes('FICTICIO')});

  let before=count();const circular={};circular.self=circular;
  svc.logEvent({nivel:'ERRO',acao:'AUDIT_CIRCULAR',erro:base,contexto:circular});
  observe('contexto circular',{persisted:count()>before});
  before=count();svc.logEvent({nivel:'ERRO',acao:'AUDIT_BIGINT',erro:base,contexto:{rowId:1n}});
  observe('contexto BigInt',{persisted:count()>before});
  const outer=new Error('AUDIT_OUTER',{cause:new Error('AUDIT_ROOT')});
  svc.logEvent({nivel:'ERRO',acao:'AUDIT_CAUSE',erro:outer});
  observe('causa original do erro',{causeSaved:JSON.stringify(parsed()).includes('AUDIT_ROOT')});
  svc.logEvent({acao:'AUDIT_ARRAY',contexto:{itens:Array.from({length:75},(_,id)=>({id}))}});
  observe('listas no contexto',{inputLength:75,savedLength:parsed().contexto.itens.length,truncationIndicated:JSON.stringify(parsed()).includes('trunc')});
  svc.logEvent({acao:'AUDIT_SIZE',contexto:{texto:'x'.repeat(250000)}});
  observe('tamanho do registro',{bytes:Buffer.byteLength(last().detalhes)});

  before=count();svc.logEvent({nivel:'ERRO',acao:'AUDIT_MASTER_DIRECT',erro:base,usuarioId:0});
  observe('identidade mestre no gravador',{persisted:count()>before,foreignKeys:db.pragma('foreign_keys',{simple:true})});
  const failing=new SystemManagerService(db);failing._customDb={prepare(){throw Error('AUDIT_DB_UNAVAILABLE');}};
  before=count();const result=failing.logEvent({nivel:'CRITICO',acao:'AUDIT_DB_DOWN',erro:base});
  observe('falha no destino dos logs',{persisted:count()>before,returnsFailure:result===false});

  before=count();
  const remote=await ui(`window.api.registrarLog({nivel:'CRITICO',modulo:'AUDIT',acao:'AUDIT_WITHOUT_SESSION',mensagem:'Evento fictício',usuarioId:${userId}})`);
  observe('registro remoto sem sessão',{reportedSuccess:remote.sucesso,persisted:count()>before,suppliedUserAccepted:last().usuario_id===userId});

  await ui(`(async()=>{const r=await window.api.login({username:'admin',senha:'admin123'});if(!r.sucesso)throw Error(r.erro);authToken=r.dados.token;currentUser=r.dados.usuario;})()`);
  before=count();
  await ui(`window.api.processarVenda({itens:[],forma_pagamento:'PIX'},authToken)`);
  const rejected=last();
  observe('validação comum de venda',{persisted:count()>before,level:rejected.nivel,action:rejected.acao,hasStack:!!JSON.parse(rejected.detalhes).erro?.stack});

  const original=ReportService.prototype.getSalesReport;
  ReportService.prototype.getSalesReport=function(){throw new Error('AUDIT_REPORT_INTERNAL_FAILURE');};
  try {
    before=count();const res=await ui(`window.api.getRelatorioVendas({},authToken)`);
    observe('falha interna do relatório via IPC',{errorReturned:res.sucesso===false,persisted:count()>before});
    before=count();await ui(`loadReports(null,1)`);await wait();
    observe('mesma falha tratada pela tela de relatórios',{persisted:count()>before});
  } finally {ReportService.prototype.getSalesReport=original;}

  before=count();const upload=await ui(`window.api.uploadImagem({base64Data:''},authToken)`);
  observe('falha no upload',{errorReturned:upload.sucesso===false,persisted:count()>before});
  before=count();await ui(`console.error('AUDIT_CAUGHT_CONSOLE: falha já tratada')`);await wait();
  observe('console.error da interface',{persisted:count()>before});

  await ui(`setTimeout(()=>{throw new TypeError('AUDIT_UI_UNCAUGHT')},0);true`);await wait();
  let renderer=db.prepare("SELECT * FROM auditoria_logs WHERE acao='FRONTEND_WINDOW_ERROR' ORDER BY id DESC LIMIT 1").get();
  observe('erro JavaScript não tratado na interface',{persisted:!!renderer,stack:!!(renderer&&JSON.parse(renderer.detalhes).erro?.stack),source:renderer&&JSON.parse(renderer.detalhes).erro?.filename,user:renderer?.usuario_id,context:renderer&&Object.keys(JSON.parse(renderer.detalhes).contexto)});
  await ui(`Promise.reject(new Error('AUDIT_UI_REJECTION'));true`);await wait();
  const rejection=db.prepare("SELECT * FROM auditoria_logs WHERE acao='FRONTEND_UNHANDLED_REJECTION' ORDER BY id DESC LIMIT 1").get();
  observe('promessa não tratada na interface',{persisted:!!rejection,stack:!!(rejection&&JSON.parse(rejection.detalhes).erro?.stack)});

  const beforeGlobal=count();process.emit('unhandledRejection',new Error('AUDIT_MAIN_REJECTION'),Promise.resolve());
  observe('gancho de promessa não tratada no processo principal',{persisted:count()>beforeGlobal,action:last().acao});
  before=count();win.webContents.emit('render-process-gone',{}, {reason:'crashed',exitCode:99});
  observe('evento simulado de queda do renderer',{persisted:count()>before});
  before=count();for(let i=0;i<5;i++)svc.logEvent({nivel:'ERRO',modulo:'UI',acao:'AUDIT_REPEAT',erro:base});
  observe('repetição do mesmo erro',{attempts:5,rowsAdded:count()-before});
  const auth=new AuthService(db);auth.logAudit(userId,'AUDIT_AUTH_FALHA','Falha fictícia na autenticação');
  const authLog=last();
  const authResult=svc.getSystemLogs({tipo:'ERROS',limit:200});
  observe('formato antigo de auditoria da autenticação',{level:authLog.nivel,module:authLog.modulo,inErrorFilter:authResult.logs.some(log=>log.id===authLog.id),hasTraceFlag:authResult.logs.find(log=>log.id===authLog.id)?.hasError});
  svc.logAudit(null,'BACKUP_AUTO_ERRO','AUDIT_BACKUP_FAIL');
  const backupLog=svc.getSystemLogs({tipo:'ERROS',limit:200}).logs.find(log=>log.acao==='BACKUP_AUTO_ERRO');
  observe('erro de backup pelo wrapper de compatibilidade',{hasStack:!!backupLog?.detalhesObj?.erro?.stack,hasTraceFlag:backupLog?.hasError,hasErrorDetails:!!backupLog?.detalhesObj?.erro});

  const manager=await ui(`(async()=>{const r=await window.api.loginGerenciador({username:'gerenciador',senha:'master2026'});if(!r.sucesso)throw Error(r.erro);authToken=r.dados.token;currentUser=r.dados.usuario;return {id:currentUser.id};})()`);
  before=count();const masterRes=await ui(`window.api.registrarLog({nivel:'ERRO',modulo:'UI',acao:'AUDIT_MASTER_UI',erro:{message:'Erro fictício'}},authToken)`);
  observe('erro enviado durante sessão mestre',{masterId:manager.id,reportedSuccess:masterRes.sucesso,persisted:count()>before});
  const capturedId=renderer?.id;
  const modal=await ui(`(async()=>{await carregarGerenciadorLogs();const log=window._gerenciadorLogsCache.find(l=>l.id===${capturedId||0});if(!log)return {found:false};abrirModalInvestigarLog(log.id);const r={found:true,visible:!document.getElementById('modalDetalhesLog').classList.contains('hidden'),stack:document.getElementById('logModalStackTrace').textContent.includes('AUDIT_UI_UNCAUGHT'),context:document.getElementById('logModalContextJson').textContent,environment:document.getElementById('logModalEnvPlatform').textContent};fecharModalInvestigarLog();return r;})()`);
  observe('modal de investigação',{...modal});
  const filtered=svc.getSystemLogs({tipo:'ERROS',busca:'AUDIT_VALID',limit:100});
  observe('contagem após filtros',{returned:filtered.logs.length,totalReported:filtered.total,actualAll:count()});
  svc.logEvent({modulo:'CREDIARIO',acao:'AUDIT_CREDIT_FILTER'});
  const creditFilter=svc.getSystemLogs({tipo:'CREDIARIO',limit:200});
  observe('filtro de crediário disponível na interface',{returnedOtherModules:creditFilter.logs.some(log=>log.modulo!=='CREDIARIO'),modules:[...new Set(creditFilter.logs.map(log=>log.modulo))]});

  const source=fs.readFileSync('main.js','utf8');
  const starts=[...source.matchAll(/ipcMain\.handle\('([^']+)'/g)];
  const coverage=starts.map((match,index)=>{const body=source.slice(match.index,starts[index+1]?.index??source.length);return {channel:match[1],handlesError:/catch\s*\(/.test(body),structuredError:/logIpcError\(/.test(body)};});
  fs.writeFileSync('audit_tmp/logs-audit-evidence.json',JSON.stringify({date:new Date().toISOString(),isolation:'Temporary database and Electron profile only; production files unchanged',observations,coverage,counts:{channels:coverage.length,catching:coverage.filter(c=>c.handlesError).length,structured:coverage.filter(c=>c.structuredError).length}},null,2));
  assert.ok(valid.erro.stack);assert.ok(renderer);assert.ok(rejection);assert.equal(modal.stack,true);
  console.log('LOGS_AUDIT_OK '+observations.length+' scenarios');
}
