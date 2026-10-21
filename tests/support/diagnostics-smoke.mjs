import assert from 'node:assert/strict';
import fs from 'node:fs';
import {getDatabase} from '../../src/config/database.js';
import {seedUsers} from '../../src/db/seed.js';
import {ReportService} from '../../src/services/reportService.js';
import {SystemManagerService} from '../../src/services/systemManagerService.js';
import {DiagnosticLogger} from '../../src/services/diagnosticLogger.js';

export async function runTests(win){
  const db=getDatabase();seedUsers(db);const service=new SystemManagerService(db),checks=[];
  const ui=code=>win.webContents.executeJavaScript(code);
  const wait=()=>new Promise(resolve=>setTimeout(resolve,200));
  const check=(name,actual,expected=true)=>{assert.deepEqual(actual,expected,name);checks.push(name);};
  const row=action=>db.prepare('SELECT * FROM auditoria_logs WHERE acao=? ORDER BY id DESC LIMIT 1').get(action);
  await ui(`(async()=>{const r=await window.api.login({username:'admin',senha:'admin123'});if(!r.sucesso)throw Error(r.erro);authToken=r.dados.token;currentUser=r.dados.usuario;renderApp();})()`);
  const orig=ReportService.prototype.getSalesReport;
  try{
    ReportService.prototype.getSalesReport=function(){throw new TypeError('DIAGNOSTICS_REPORT_FAILURE');};
    const r=await ui(`window.api.getRelatorioVendas({},authToken)`);
    check('IPC devolve identificador de diagnóstico',typeof r.diagnosticoId,'string');
    const report=row('FALHA_relatorios_vendas'.toUpperCase());
    check('falha de relatório persistida',!!report);const data=JSON.parse(report.detalhes);
    check('pilha original preservada',data.erro.stack.includes('ReportService.getSalesReport'));
    check('operação tem duração',typeof data.operacao.duracao_ms,'number');
    check('operação tem sessão',typeof data.operacao.sessao,'string');
    await ui(`loadReports(null,1)`);await wait();
    const entries=db.prepare("SELECT * FROM auditoria_logs WHERE detalhes LIKE '%DIAGNOSTICS_REPORT_FAILURE%'").all();
    check('interface não duplica falha já registrada pelo IPC',entries.every(entry=>entry.modulo==='RELATORIOS'));
    check('duas chamadas distintas têm dois diagnósticos',entries.reduce((n,entry)=>n+(JSON.parse(entry.detalhes).ocorrencias||1),0),2);
  }finally{ReportService.prototype.getSalesReport=orig;}
  await ui(`window.api.processarVenda({itens:[],forma_pagamento:'PIX'},authToken)`);
  check('venda vazia classificada como aviso',row('FALHA_PDV_PROCESSAR_VENDA').nivel,'AVISO');
  await ui(`window.api.uploadImagem({base64Data:''},authToken)`);
  check('upload com falha é registrado',!!row('FALHA_PRODUTOS_UPLOAD_IMAGEM'));

  await ui(`console.error('Erro capturado de teste',new Error('DIAGNOSTICS_CAUGHT senha=SEGREDO_TESTE',{cause:new Error('CAUSA_ORIGINAL')}))`);await wait();
  const caught=row('FRONTEND_CAUGHT_ERROR'),caughtData=JSON.parse(caught.detalhes);
  check('erro tratado da interface é registrado',!!caught);check('senha não aparece no log',!caught.detalhes.includes('SEGREDO_TESTE'));
  check('causa da interface é preservada',caughtData.erro.cause.message,'CAUSA_ORIGINAL');
  check('tela identificada',caughtData.contexto.tela,'navDashboard');
  check('origem renderer identificada',caughtData.ambiente.processo,'renderer');
  await ui(`setTimeout(()=>{throw Error('DIAGNOSTICS_UNCAUGHT')},0);true`);await wait();
  check('erro global é registrado',!!row('FRONTEND_WINDOW_ERROR'));
  await ui(`Promise.reject(new Error('DIAGNOSTICS_REJECTION'));true`);await wait();
  check('promessa da interface é registrada',!!row('FRONTEND_UNHANDLED_REJECTION'));

  const forged=await ui(`window.api.registrarLog({acao:'FORJADO',usuarioId:1,nivel:'CRITICO',modulo:'AUTH'})`);
  check('evento arbitrário rejeitado',forged.sucesso,false);
  const anonymous=await ui(`window.api.registrarLog({acao:'FRONTEND_CAUGHT_ERROR',mensagem:'DIAGNOSTICS_ANON',usuarioId:1,nivel:'CRITICO',modulo:'AUTH'})`);
  check('diagnóstico pré-login permitido',anonymous.sucesso);
  const anon=row('FRONTEND_CAUGHT_ERROR');check('identidade informada pelo payload ignorada',anon.usuario_id,null);
  check('módulo remoto é definido pelo servidor',anon.modulo,'UI');
  check('nível remoto é definido pelo servidor',anon.nivel,'ERRO');
  check('ator anônimo explícito',JSON.parse(anon.detalhes).ator.tipo,'ANONIMO');

  await ui(`(async()=>{const r=await window.api.loginGerenciador({username:'gerenciador',senha:'master2026'});if(!r.sucesso)throw Error(r.erro);authToken=r.dados.token;currentUser=r.dados.usuario;renderApp();})()`);
  const master=await ui(`window.api.registrarLog({acao:'FRONTEND_CAUGHT_ERROR',mensagem:'DIAGNOSTICS_MASTER',erro:{message:'Erro mestre',stack:'pilha mestre'}},authToken)`);
  check('erro mestre persistido no banco',master.destino,'banco');
  check('mestre não vira operador falso',row('FRONTEND_CAUGHT_ERROR').usuario_id,null);
  check('identidade mestre mantida',JSON.parse(row('FRONTEND_CAUGHT_ERROR').detalhes).ator.tipo,'GERENCIADOR');
  const masterModal=await ui(`(async()=>{document.getElementById('logInputBusca').value='DIAGNOSTICS_MASTER';await carregarGerenciadorLogs();const log=window._gerenciadorLogsCache[0];abrirModalInvestigarLog(log.id);return {operator:document.getElementById('logModalOperador').textContent,version:document.getElementById('logModalEnvVersion').textContent,stack:document.getElementById('logModalStackTrace').textContent};})()`);
  check('modal identifica mestre',masterModal.operator,'Gerenciador (Master)');
  check('modal identifica versão',!!masterModal.version&&masterModal.version!=='--');check('modal exibe pilha correta',masterModal.stack,'pilha mestre');
  await ui(`fecharModalInvestigarLog()`);

  service.logEvent({nivel:'ERRO',modulo:'BACKUP',acao:'TEST_NO_STACK',mensagem:'DIAGNOSTICS_NO_STACK'});
  const noStack=await ui(`(async()=>{document.getElementById('logInputBusca').value='DIAGNOSTICS_NO_STACK';await carregarGerenciadorLogs();const flag=document.getElementById('logsTableBody').textContent.includes('RASTREIO DISPONÍVEL');abrirModalInvestigarLog(window._gerenciadorLogsCache[0].id);const text=document.getElementById('logModalStackTrace').textContent;fecharModalInvestigarLog();return {flag,text};})()`);
  check('selo de rastreamento não aparece sem pilha',noStack.flag,false);
  check('modal informa ausência de rastreamento',noStack.text.includes('Sem rastreamento técnico'));
  for(let i=0;i<201;i++)service.logEvent({modulo:'CREDIARIO',acao:'PAGE_CREDIT_'+i,mensagem:'DIAGNOSTICS_PAGE'});
  service.logEvent({modulo:'PDV',acao:'PAGE_OTHER',mensagem:'DIAGNOSTICS_PAGE'});
  const pages=await ui(`(async()=>{document.getElementById('logInputBusca').value='DIAGNOSTICS_PAGE';document.getElementById('logFiltroTipo').value='CREDIARIO';const out=[];for(const page of [1,2,3]){await carregarGerenciadorLogs(page);out.push({size:window._gerenciadorLogsCache.length,onlyCredit:window._gerenciadorLogsCache.every(log=>log.modulo==='CREDIARIO'),next:document.getElementById('logsNextPage').disabled,previous:document.getElementById('logsPreviousPage').disabled});}return out;})()`);
  check('paginação de 201 registros',[...pages.map(p=>p.size)],[100,100,1]);
  check('filtro crediário respeitado',pages.every(p=>p.onlyCredit));
  check('primeira página sem anterior',pages[0].previous);check('última página sem próxima',pages[2].next);
  const originalLog=SystemManagerService.prototype.logEvent;
  try{
    const fallback=new DiagnosticLogger({getDatabase:()=>{throw new Error('SQLITE_CANTOPEN simulado');}});
    SystemManagerService.prototype.logEvent=function(input){return fallback.logEvent(input);};
    const result=await ui(`window.api.registrarLog({acao:'FRONTEND_CAUGHT_ERROR',mensagem:'DIAGNOSTICS_FALLBACK',erro:{message:'Erro original preservado',stack:'pilha original'}},authToken)`);
    check('API informa destino alternativo real',result.destino,'arquivo');check('API não afirma gravação em banco',result.persistidoNoBanco,false);
    SystemManagerService.prototype.logEvent=()=>({sucesso:false,destino:null,persistidoNoBanco:false});
    const failure=await ui(`window.api.registrarLog({acao:'FRONTEND_CAUGHT_ERROR',mensagem:'DIAGNOSTICS_BOTH_FAILED'},authToken)`);
    check('API não retorna sucesso quando nenhum destino funciona',failure.sucesso,false);
  }finally{SystemManagerService.prototype.logEvent=originalLog;}
  const fallbackNotice=await ui(`(async()=>{await carregarGerenciadorLogs();return !document.getElementById('logsFallbackInfo').classList.contains('hidden');})()`);
  check('painel informa existência de arquivo alternativo',fallbackNotice);
  win.webContents.emit('render-process-gone',{}, {reason:'crashed',exitCode:99});
  check('queda do renderer registrada',row('RENDERER_ENCERRADO').nivel,'CRITICO');
  const limits=await ui(`(async()=>{let rejected=0;for(let i=0;i<65;i++){const r=await window.api.registrarLog({acao:'FRONTEND_CAUGHT_ERROR',mensagem:'Limite '+i},authToken);if(!r.sucesso)rejected++;}return rejected;})()`);
  check('registro remoto tem limite de volume',limits>0);
  check('integridade referencial',db.pragma('foreign_key_check'),[]);
  if(process.env.PDV_DIAGNOSTICS_OUTPUT)fs.writeFileSync(process.env.PDV_DIAGNOSTICS_OUTPUT,JSON.stringify({checks,passed:checks.length},null,2));
  console.log('DIAGNOSTICS_SMOKE_OK '+checks.length);
}
