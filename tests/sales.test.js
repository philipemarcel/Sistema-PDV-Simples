import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {getDatabase,closeDatabase} from '../src/config/database.js';
import {ProductService} from '../src/services/productService.js';
import {SaleService} from '../src/services/saleService.js';
const db=getDatabase(),products=new ProductService(db),sales=new SaleService(db);
after(closeDatabase);
const category=db.prepare("INSERT INTO categorias(nome) VALUES('Teste')").run().lastInsertRowid;
products.createProduct({id:'P',nome:'Produto',categoria_id:category,quantidade_estoque:160,preco_venda:10,preco_custo:4,usuario_id:1});
test('venda e estorno mantêm integridade e rejeitam segundo estorno',()=>{
  const sale=sales.createSale({usuario_id:1,itens:[{produto_id:'P',quantidade:2}],forma_pagamento:'PIX'});
  assert.equal(db.prepare('SELECT quantidade_estoque q FROM produtos').get().q,158);
  sales.refundSale({venda_id:sale.id,motivo:'Teste',admin_id:1});
  assert.equal(db.prepare('SELECT quantidade_estoque q FROM produtos').get().q,160);
  assert.throws(()=>sales.refundSale({venda_id:sale.id,motivo:'Teste',admin_id:1}),/estornada|concluída/i);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM devolucoes').get().n,1);
  assert.deepEqual(db.pragma('foreign_key_check'),[]);
});

test('venda com produto a prazo (200 à vista / 4x60) classifica automaticamente acréscimos entre Cartão e Dinheiro/PIX', () => {
  products.createProduct({
    id: 'P_200_4X60',
    nome: 'Kit Presente',
    categoria_id: category,
    quantidade_estoque: 20,
    preco_venda: 200,
    preco_custo: 100,
    parcelas_prazo: 4,
    valor_parcela_prazo: 60,
    usuario_id: 1
  });

  // 1) Venda no Cartão de Crédito usando preço a prazo -> classifica automaticamente como acrescimo_cartao (40.00)
  const saleCartao = sales.createSale({
    usuario_id: 1,
    usar_preco_prazo: true,
    itens: [{ produto_id: 'P_200_4X60', quantidade: 1 }],
    forma_pagamento: 'CARTAO_CREDITO',
    parcelas: 4
  });
  assert.equal(saleCartao.total_bruto, 200);
  assert.equal(saleCartao.total_acrescimo, 40);
  assert.equal(saleCartao.acrescimo_cartao, 40);
  assert.equal(saleCartao.acrescimo_loja, 0);
  assert.equal(saleCartao.total_liquido, 240);
  assert.equal(saleCartao.liquido_loja, 200);

  // 2) Venda no PIX / Dinheiro usando preço a prazo -> classifica automaticamente como acrescimo_loja (40.00)
  const salePix = sales.createSale({
    usuario_id: 1,
    usar_preco_prazo: true,
    itens: [{ produto_id: 'P_200_4X60', quantidade: 1 }],
    forma_pagamento: 'PIX',
    parcelas: 1
  });
  assert.equal(salePix.total_bruto, 200);
  assert.equal(salePix.total_acrescimo, 40);
  assert.equal(salePix.acrescimo_cartao, 0);
  assert.equal(salePix.acrescimo_loja, 40);
  assert.equal(salePix.total_liquido, 240);
  assert.equal(salePix.liquido_loja, 240);

  // 3) Venda Múltipla (metade PIX = 120, metade Cartão = 120) com acréscimo automático de 40 -> divide 20 Cartão e 20 Dinheiro/PIX
  const saleMultiplo = sales.createSale({
    usuario_id: 1,
    usar_preco_prazo: true,
    itens: [{ produto_id: 'P_200_4X60', quantidade: 1 }],
    forma_pagamento: 'MULTIPLO',
    pagamentos: [
      { forma_pagamento: 'PIX', valor: 120, parcelas: 1 },
      { forma_pagamento: 'CARTAO_CREDITO', valor: 120, parcelas: 4 }
    ]
  });
  assert.equal(saleMultiplo.total_bruto, 200);
  assert.equal(saleMultiplo.total_acrescimo, 40);
  assert.equal(saleMultiplo.acrescimo_cartao, 20);
  assert.equal(saleMultiplo.acrescimo_loja, 20);
  assert.equal(saleMultiplo.total_liquido, 240);
  assert.equal(saleMultiplo.liquido_loja, 220);
});

