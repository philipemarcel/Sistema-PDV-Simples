import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {getDatabase,closeDatabase} from '../src/config/database.js';
import {resolveMediaPath} from '../src/utils/media.js';
import {containedPath} from '../src/utils/archive.js';
import {ClientService} from '../src/services/clientService.js';
import {ProductService} from '../src/services/productService.js';
import {SaleService} from '../src/services/saleService.js';
import {ReportService} from '../src/services/reportService.js';
import {SystemManagerService} from '../src/services/systemManagerService.js';
import {BackupScheduler,nextDailyBackup} from '../src/services/backupScheduler.js';
import {BackupService} from '../src/services/backupService.js';
const db=getDatabase();after(closeDatabase);
test('mídia rejeita travessia, bancos e arquivos fora da raiz',()=>{
  const uploads=process.env.UPLOAD_DIR,publicRoot=path.join(path.dirname(process.env.DB_PATH),'public');
  assert.equal(resolveMediaPath('media://uploads/produtos/a.webp',uploads,publicRoot),path.join(uploads,'produtos','a.webp'));
  for(const url of ['media://uploads/%2e%2e/pdv.db','media://pdv.db','media://public/.env','media://uploads/..%5csecret.png']) assert.throws(()=>resolveMediaPath(url,uploads,publicRoot));
  assert.throws(()=>containedPath(uploads,'C:\\dados.png'));
});
test('clientes navegam além de 50 e totais incluem dívida fora da página',()=>{
  const clients=new ClientService(db);
  for(let i=0;i<55;i++)clients.createClient({nome:'Cliente '+String(i).padStart(2,'0')});
  const client=clients.createClient({nome:'Último'});
  const cat=db.prepare("INSERT INTO categorias(nome) VALUES('Clientes')").run().lastInsertRowid;
  new ProductService(db).createProduct({id:'CLI',nome:'Produto',categoria_id:cat,quantidade_estoque:1,preco_venda:10,preco_custo:4,usuario_id:1});
  new SaleService(db).createSale({usuario_id:1,cliente_id:client.id,itens:[{produto_id:'CLI',quantidade:1}],forma_pagamento:'CREDITO_LOJA'});
  assert.equal(clients.listClients().clientes.length,50);
  assert.equal(clients.listClients().metricas.saldo_devedor_total,10);
  assert.equal(clients.listClients({page:2}).clientes.length,6);
  assert.throws(()=>clients.updateClient(client.id,{nome:'Último',cpf:'123'}),/CPF/);
});
test('CSV de estoque exporta todos os registros',()=>{
  for(let i=0;i<125;i++)new ProductService(db).moveStock({produto_id:'CLI',tipo:'ENTRADA_MANUAL',quantidade:1,motivo:'CSV',usuario_id:1});
  const reports=new ReportService(db),count=db.prepare('SELECT COUNT(*) n FROM movimentacoes_estoque').get().n;
  assert.equal(reports.exportStockMovementsCsv({periodo:'todos'}).trim().split('\n').length,count+1);
});
test('agendamento diário passa para amanhã e evita backups simultâneos',async()=>{
  const now=new Date(2026,9,13,22,1),next=nextDailyBackup(now,'22:00');
  assert.equal(next.getDate(),14);assert.equal(next.getHours(),22);
  let calls=0,release;
  const scheduler=new BackupScheduler(()=>{calls++;return new Promise(resolve=>release=resolve);});
  const a=scheduler.run('DIARIO'),b=scheduler.run('MANUAL');
  await Promise.resolve();assert.equal(calls,1);release();await Promise.all([a,b]);scheduler.stop();
  const manager=new SystemManagerService(db);
  for(const cfg of [{intervalo_horas:0},{max_arquivos_retencao:0},{horario_diario:'25:00'}])assert.throws(()=>manager.saveBackupRoutineConfig(cfg),/inválidos/);
});
test('backup aplica intervalo e retenção configurados e preserva nomes distintos',async()=>{
  new SystemManagerService(db).saveBackupRoutineConfig({intervalo_horas:6,horario_diario:'21:00',max_arquivos_retencao:2,backup_ao_fechar:false});
  const backup=new BackupService();
  backup.setAutoBackupDir(path.join(path.dirname(process.env.DB_PATH),'routine-backups'));
  const a=await backup.runAutoBackup();assert.match(a.nomeArquivo,/Auto_6h/);
  const results=await Promise.all([backup.runAutoBackup('MANUAL'),backup.runAutoBackup('MANUAL')]);
  assert.notEqual(results[0].nomeArquivo,results[1].nomeArquivo);
  assert.equal(backup.listAutoBackups().length,2);
  assert.equal(backup.getAutoBackupStatus().aoFechar,false);
  assert.equal(backup.getAutoBackupStatus().horarioDiario,'21:00');
});
