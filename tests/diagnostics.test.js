import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {getDatabase} from '../src/config/database.js';
import {DiagnosticLogger,sanitizeDiagnostic,classifyOperationError} from '../src/services/diagnosticLogger.js';
import {SystemManagerService} from '../src/services/systemManagerService.js';
import {AuthService} from '../src/services/authService.js';
import {diagnosticContext} from '../src/utils/diagnosticContext.js';

const db=getDatabase(),service=new SystemManagerService(db);
const last=()=>db.prepare('SELECT * FROM auditoria_logs ORDER BY id DESC LIMIT 1').get();

test('diagnóstico protege segredos em campos, texto livre, pilha e causas',()=>{
  const e=new Error('token=SEGREDO123',{cause:new Error('password="SEGREDO COM ESPACO"')});
  e.authorization='Bearer OUTROSEGREDO';
  const safe=sanitizeDiagnostic({senhaAdminAtual:'SEGREDO',senha_admin:'SEGREDO',senha_hash:'SEGREDO',access_token:'SEGREDO',authorization:'SEGREDO',aninhado:{cpf:'000.000.000-00'},erro:e});
  assert.equal(safe.senhaAdminAtual,'[PROTEGIDO]');assert.equal(safe.aninhado.cpf,'[PROTEGIDO]');
  assert.doesNotMatch(JSON.stringify(safe),/SEGREDO|OUTROSEGREDO/);
  assert.ok(safe.erro.cause.stack);assert.ok(safe.erro.stack);
});
test('contextos circulares, BigInt e listas extensas não perdem o erro',()=>{
  const context={id:9007199254740993n,itens:Array.from({length:70},(_,id)=>id)};context.self=context;
  const result=service.logEvent({nivel:'ERRO',acao:'TEST_CONTEXT',erro:new Error('Teste de contexto'),contexto:context});
  assert.equal(result.destino,'banco');const p=JSON.parse(last().detalhes);
  assert.equal(p.contexto.id,'9007199254740993');assert.equal(p.contexto.self,'[REFERÊNCIA CIRCULAR]');
  assert.match(p.contexto.itens.at(-1),/20 itens omitidos/);assert.ok(p.erro.stack);
});
test('registro respeita 32 KB também com Unicode e conserva mensagem e metadados de versão',()=>{
  const data={};for(let i=0;i<40;i++)data['field'+i]='語'.repeat(6000);
  service.logEvent({acao:'TEST_SIZE',mensagem:'Erro grande',erro:{message:'Falha',stack:'語'.repeat(15000),data},contexto:data});
  const row=last(),p=JSON.parse(row.detalhes);assert.ok(Buffer.byteLength(row.detalhes)<=32768);
  assert.equal(p.mensagem,'Erro grande');assert.ok(p.ambiente.app_version);assert.ok(p.ambiente.node_version);
});
test('mestre é persistido sem violar chave estrangeira e sem atribuição a operador falso',()=>{
  const saved=service.logEvent({nivel:'ERRO',acao:'TEST_MASTER',usuarioId:0,erro:new Error('Falha mestre')});
  assert.equal(saved.destino,'banco');assert.equal(last().usuario_id,null);assert.equal(JSON.parse(last().detalhes).ator.tipo,'GERENCIADOR');
  assert.deepEqual(db.pragma('foreign_key_check'),[]);
});
test('arquivo alternativo sanitizado tem rotação e resultado explícito de gravação',()=>{
  const dir=path.join(process.env.PDV_TEST_ROOT,'fallback-unit');
  const logger=new DiagnosticLogger({getDatabase:()=>{throw Error('authorization=SECRETO_DB');},directory:dir,rotationBytes:100});
  for(let i=0;i<7;i++)assert.equal(logger.logEvent({acao:'TEST_FALLBACK',erro:new Error('senha=SEGREDO_'+i)}).destino,'arquivo');
  const files=fs.readdirSync(dir);assert.equal(files.length,4);
  for(const name of files){const content=fs.readFileSync(path.join(dir,name),'utf8');assert.doesNotMatch(content,/SEGREDO|SECRETO_DB/);JSON.parse(content.trim());}
  const blocked=path.join(process.env.PDV_TEST_ROOT,'blocked-fallback');fs.writeFileSync(blocked,'arquivo');
  assert.equal(new DiagnosticLogger({directory:blocked}).logEvent({acao:'TEST_BOTH_FAIL'}).sucesso,false);
});
test('repetições agrupam por ator e sessão durante janela limitada',()=>{
  let time=Date.now();const logger=new DiagnosticLogger({getDatabase:()=>db,now:()=>time});
  const data={nivel:'ERRO',acao:'TEST_GROUP',erro:{message:'Falha repetida',stack:'pilha fixa'},usuarioId:1,operacao:{sessao:'a',id:'primeira'}};
  const first=logger.logEvent(data);for(let i=0;i<4;i++)assert.equal(logger.logEvent({...data,operacao:{sessao:'a',id:'repeticao-'+i}}).id,first.id);
  const grouped=JSON.parse(db.prepare('SELECT detalhes FROM auditoria_logs WHERE id=?').get(first.id).detalhes);
  assert.equal(grouped.ocorrencias,5);assert.equal(grouped.operacao.id,'primeira');assert.equal(grouped.ultima_operacao.id,'repeticao-3');
  assert.notEqual(logger.logEvent({...data,operacao:{sessao:'b'}}).id,first.id);
  time+=10001;assert.notEqual(logger.logEvent(data).id,first.id);
});
test('filtro crediário e paginação retornam somente registros correspondentes',()=>{
  for(let i=0;i<111;i++)service.logEvent({acao:'TEST_PAGE_'+i,modulo:'CREDIARIO'});
  service.logEvent({acao:'TEST_PAGE_OTHER',modulo:'PDV'});
  const page=service.getSystemLogs({tipo:'CREDIARIO',busca:'TEST_PAGE_',limit:100,offset:100});
  assert.equal(page.logs.length,11);assert.equal(page.totalFiltrado,111);assert.ok(page.logs.every(l=>l.modulo==='CREDIARIO'));
  assert.ok(page.total>page.totalFiltrado);
});
test('rastreamento é indicado apenas quando existe; auditoria auth usa módulo e nível próprios',()=>{
  service.logAudit(null,'BACKUP_AUTO_ERRO','Mensagem sem pilha');
  let log=service.getSystemLogs({busca:'BACKUP_AUTO_ERRO'}).logs[0];assert.equal(log.hasError,true);assert.equal(log.hasStack,false);
  new AuthService(db).logAudit(1,'TEST_LOGIN_FALHA','Falha controlada');
  log=service.getSystemLogs({busca:'TEST_LOGIN_FALHA'}).logs[0];assert.equal(log.modulo,'AUTH');assert.equal(log.nivel,'ERRO');
  db.prepare("INSERT INTO auditoria_logs(acao,detalhes) VALUES ('LEGACY_LOGIN_FALHA','Histórico')").run();
  log=service.getSystemLogs({tipo:'ERROS',busca:'LEGACY_LOGIN_FALHA'}).logs[0];assert.equal(log.modulo,'AUTH');assert.equal(log.nivel,'ERRO');
});
test('validação comum é aviso e parâmetros selecionados não copiam formulário',()=>{
  assert.equal(classifyOperationError(new Error('A venda deve conter pelo menos um item.')),'AVISO');
  assert.equal(classifyOperationError(new TypeError('Cannot read undefined')),'ERRO');
  const summary=diagnosticContext([{nome:'Cliente',cpf:'000',senha:'abc',base64Data:'foto',venda_id:2,itens:[{produto_id:'x',nome:'Privado'}]}]);
  assert.deepEqual(summary,{venda_id:2,itensQuantidade:1});
});
