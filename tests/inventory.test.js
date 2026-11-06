import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {getDatabase,closeDatabase} from '../src/config/database.js';
import {ProductService} from '../src/services/productService.js';
import {SaleService} from '../src/services/saleService.js';
const db=getDatabase(),products=new ProductService(db),sales=new SaleService(db);
after(closeDatabase);
const category=db.prepare("INSERT INTO categorias(nome) VALUES('Teste')").run().lastInsertRowid;
products.createProduct({id:'P',nome:'Produto',categoria_id:category,quantidade_estoque:160,preco_venda:10,preco_custo:4,usuario_id:1});
test('caixa recebe estoque sem custos; administrador recebe métricas globais',()=>{
  assert.equal(products.getProductById('P','CAIXA').preco_custo,undefined);
  const list=products.listProducts({},'CAIXA');
  assert.equal(list.produtos[0].preco_custo,undefined);
  assert.equal(list.metricas_estoque,undefined);
  const overview=products.getStockOverview('CAIXA');
  assert.equal(overview.totais.custo_total,undefined);
  assert.equal(overview.categorias[0].custo_total,undefined);
  assert.equal(overview.produtos[0].preco_custo,undefined);
  assert.equal(products.listProducts({},'ADMIN').metricas_estoque.custo_total_estoque,640);
});

test('data_validade é opcional no produto e gera alertas de vencimento em 3 meses', () => {
  // Produto criado sem data_validade (opcional)
  const pSemVal = products.getProductById('P', 'ADMIN');
  assert.equal(pSemVal.data_validade, null);
  assert.equal(pSemVal.status_validade, 'SEM_VALIDADE');
  assert.equal(pSemVal.dias_para_vencer, null);

  const hoje = new Date();
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const dataVencida = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 5);
  const dataEm2Meses = new Date(hoje.getFullYear(), hoje.getMonth() + 2, hoje.getDate());
  const dataEm6Meses = new Date(hoje.getFullYear(), hoje.getMonth() + 6, hoje.getDate());

  const prodVencido = products.createProduct({
    id: 'P_VENC',
    nome: 'Produto Vencido',
    categoria_id: category,
    quantidade_estoque: 5,
    preco_venda: 20,
    preco_custo: 10,
    data_validade: fmt(dataVencida),
    usuario_id: 1
  });
  assert.equal(prodVencido.status_validade, 'VENCIDO');
  assert.ok(prodVencido.dias_para_vencer < 0);

  const prodVencendo3m = products.createProduct({
    id: 'P_3M',
    nome: 'Produto Vencendo em 2 Meses',
    categoria_id: category,
    quantidade_estoque: 8,
    preco_venda: 35,
    preco_custo: 15,
    data_validade: fmt(dataEm2Meses),
    usuario_id: 1
  });
  assert.equal(prodVencendo3m.status_validade, 'VENCENDO_3M');
  assert.ok(prodVencendo3m.dias_para_vencer >= 0);

  const prodEmDia = products.createProduct({
    id: 'P_OK',
    nome: 'Produto Validade Longa',
    categoria_id: category,
    quantidade_estoque: 12,
    preco_venda: 50,
    preco_custo: 25,
    data_validade: fmt(dataEm6Meses),
    usuario_id: 1
  });
  assert.equal(prodEmDia.status_validade, 'EM_DIA');

  // Resumo de alertas de validade (3 meses + vencidos)
  const listAll = products.listProducts({}, 'ADMIN');
  assert.ok(listAll.alertas_validade);
  assert.equal(listAll.alertas_validade.vencidos_count, 1);
  assert.equal(listAll.alertas_validade.vencendo_3_meses_count, 1);
  assert.equal(listAll.alertas_validade.total_em_alerta, 2);

  // Filtros de validade
  const listAlerta = products.listProducts({ validade: 'ALERTA_3M' }, 'ADMIN');
  assert.equal(listAlerta.produtos.length, 2);

  const listApenas3m = products.listProducts({ validade: 'VENCENDO_3M' }, 'ADMIN');
  assert.equal(listApenas3m.produtos.length, 1);
  assert.equal(listApenas3m.produtos[0].id, 'P_3M');

  const listSemValidade = products.listProducts({ validade: 'SEM_VALIDADE' }, 'ADMIN');
  assert.equal(listSemValidade.produtos.length, 1);
  assert.equal(listSemValidade.produtos[0].id, 'P');

  // Edição: remover data_validade opcional (limpar para null/vazio)
  const atualizadoSemVal = products.updateProduct('P_OK', { data_validade: '' });
  assert.equal(atualizadoSemVal.data_validade, null);
  assert.equal(atualizadoSemVal.status_validade, 'SEM_VALIDADE');
});

test('opção de valor de parcelas a prazo (ex: à vista 200, a prazo 4x60) calcula total e acréscimo embutido', () => {
  const prodPrazo = products.createProduct({
    id: 'P_PRAZO_200',
    nome: 'Perfume Importado',
    categoria_id: category,
    quantidade_estoque: 10,
    preco_venda: 200,
    preco_custo: 110,
    parcelas_prazo: 4,
    valor_parcela_prazo: 60,
    usuario_id: 1
  });

  assert.equal(prodPrazo.preco_venda, 200);
  assert.equal(prodPrazo.parcelas_prazo, 4);
  assert.equal(prodPrazo.valor_parcela_prazo, 60);
  assert.equal(prodPrazo.preco_prazo_total, 240);
  assert.equal(prodPrazo.acrescimo_prazo_unitario, 40);

  // Atualizar para 3x de 75 (total 225, acréscimo 25)
  const atualizado = products.updateProduct('P_PRAZO_200', {
    parcelas_prazo: 3,
    valor_parcela_prazo: 75
  });
  assert.equal(atualizado.parcelas_prazo, 3);
  assert.equal(atualizado.valor_parcela_prazo, 75);
  assert.equal(atualizado.preco_prazo_total, 225);
  assert.equal(atualizado.acrescimo_prazo_unitario, 25);

  // Limpar configuração opcional de parcelas a prazo
  const semPrazo = products.updateProduct('P_PRAZO_200', {
    parcelas_prazo: null,
    valor_parcela_prazo: null
  });
  assert.equal(semPrazo.parcelas_prazo, null);
  assert.equal(semPrazo.valor_parcela_prazo, null);
  assert.equal(semPrazo.preco_prazo_total, null);
  assert.equal(semPrazo.acrescimo_prazo_unitario, 0);
});


