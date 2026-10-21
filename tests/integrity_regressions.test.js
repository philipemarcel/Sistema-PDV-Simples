import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { getDatabase, closeDatabase } from '../src/config/database.js';
import { seedUsers } from '../src/db/seed.js';
import { ProductService } from '../src/services/productService.js';
import { SaleService } from '../src/services/saleService.js';
import { ClientService } from '../src/services/clientService.js';
import { CreditOrderService } from '../src/services/creditOrderService.js';
import { CategoryService } from '../src/services/categoryService.js';
import { proportionalDiscount } from '../src/utils/money.js';

afterEach(closeDatabase);
function fixture() {
  const db = getDatabase(':memory:'); seedUsers(db);
  const category = db.prepare("INSERT INTO categorias(nome) VALUES('Integridade')").run().lastInsertRowid;
  const products = new ProductService(db);
  const product = { id: 'P', nome: 'Produto', categoria_id: category, quantidade_estoque: 100, preco_venda: 10, preco_custo: 4, usuario_id: 1 };
  products.createProduct(product);
  const client = new ClientService(db).createClient({ nome: 'Cliente' });
  return { db, products, product, client, sales: new SaleService(db), editor: new CreditOrderService(db) };
}

test('estoque recusa frações, sufixos, valores não finitos e estouro sem gravar', () => {
  const { db, products, product } = fixture();
  const before = db.prepare('SELECT * FROM produtos').get();
  const movements = db.prepare('SELECT * FROM movimentacoes_estoque').all();
  for (const quantity of [1.75, '1.75', '2abc', NaN, Infinity, -1, '', null, true, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => products.createProduct({ ...product, id: 'INVALID', quantidade_estoque: quantity }));
    assert.throws(() => products.moveStock({ produto_id: 'P', tipo: 'ENTRADA_MANUAL', quantidade: quantity, motivo: 'Teste', usuario_id: 1 }));
  }
  assert.throws(() => products.moveStock({ produto_id: 'P', tipo: 'ENTRADA_MANUAL', quantidade: Number.MAX_SAFE_INTEGER, motivo: 'Limite', usuario_id: 1 }), /limite/);
  assert.deepEqual(db.prepare('SELECT * FROM produtos').get(), before);
  assert.deepEqual(db.prepare('SELECT * FROM movimentacoes_estoque').all(), movements);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM produtos WHERE id='INVALID'").get().n, 0);
  products.moveStock({ produto_id: 'P', tipo: 'SAIDA_MANUAL', quantidade: '3', motivo: 'Inteiro em texto', usuario_id: 1 });
  assert.equal(products.getProductById('P').quantidade_estoque, 97);
});

test('preço e custo exigem números monetários válidos no cadastro e alteração', () => {
  const { db, products, product } = fixture();
  const before = db.prepare('SELECT * FROM produtos').get();
  for (const field of ['preco_venda', 'preco_custo']) {
    for (const value of [NaN, Infinity, -Infinity, 'Infinity', '12abc', -1, null, '', true, Number.MAX_SAFE_INTEGER]) {
      assert.throws(() => products.createProduct({ ...product, id: 'INVALID', [field]: value }));
      assert.throws(() => products.updateProduct('P', { [field]: value }));
    }
  }
  assert.deepEqual(db.prepare('SELECT * FROM produtos').get(), before);
  const free = products.createProduct({ ...product, id: 'FREE', quantidade_estoque: '0', preco_venda: '0', preco_custo: '0' });
  assert.equal(free.preco_venda, 0); assert.equal(free.quantidade_estoque, 0);
  assert.equal(products.updateProduct('FREE', { preco_venda: '1.10', preco_custo: '0.50' }).preco_venda, 1.1);
});

test('taxa de cartão sem cartão é recusada na venda e no editor com rollback', () => {
  const { db, sales, editor, client } = fixture();
  const input = { usuario_id: 1, cliente_id: client.id, itens: [{ produto_id: 'P', quantidade: 1 }], acrescimo_cartao: 2 };
  for (const method of ['PIX', 'DINHEIRO', 'CREDITO_LOJA']) {
    assert.throws(() => sales.createSale({ ...input, forma_pagamento: method }), /taxa de cartão/);
  }
  assert.throws(() => sales.createSale({ ...input, forma_pagamento: 'MULTIPLO', pagamentos: [{ forma_pagamento: 'PIX', valor: 6 }, { forma_pagamento: 'DINHEIRO', valor: 6 }] }), /taxa de cartão/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM vendas').get().n, 0);
  assert.equal(db.prepare('SELECT quantidade_estoque q FROM produtos').get().q, 100);
  const sale = sales.createSale({ ...input, acrescimo_cartao: 0, forma_pagamento: 'CREDITO_LOJA' });
  const order = editor.prepareOrder(sale.id);
  assert.throws(() => editor.updateOrder({ venda_id: sale.id, usuario_id: 1, versao: order.versao, motivo: 'Taxa inválida', itens: input.itens, pagamentos: [{ forma_pagamento: 'CREDITO_LOJA', valor: 12 }], acrescimo_cartao: 2 }), /taxa de cartão/);
  assert.equal(editor.prepareOrder(sale.id).versao, order.versao);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM venda_edicoes').get().n, 0);
});

test('cartão simples e misto aceitam taxa e acréscimo da loja permanece independente', () => {
  const { sales } = fixture();
  const input = { usuario_id: 1, itens: [{ produto_id: 'P', quantidade: 1 }], acrescimo_cartao: 2 };
  assert.equal(sales.createSale({ ...input, forma_pagamento: 'CARTAO_DEBITO' }).total_liquido, 12);
  assert.equal(sales.createSale({ ...input, forma_pagamento: 'MULTIPLO', pagamentos: [{ forma_pagamento: 'CARTAO_CREDITO', valor: 5 }, { forma_pagamento: 'PIX', valor: 7 }] }).total_liquido, 12);
  assert.equal(sales.createSale({ ...input, acrescimo_cartao: 0, acrescimo_loja: 2, forma_pagamento: 'PIX' }).liquido_loja, 12);
});

test('desconto de R$ 1 em três unidades permanece estável em revisões sucessivas', () => {
  const { sales, editor, client, db } = fixture();
  const sale = sales.createSale({ usuario_id: 1, cliente_id: client.id, itens: [{ produto_id: 'P', quantidade: 3, desconto: 1 }], forma_pagamento: 'CREDITO_LOJA' });
  let order = editor.prepareOrder(sale.id);
  for (const quantity of [1, 3, 2, 3, 7, 3]) {
    const total = (1000 * quantity - Math.round(100 * quantity / 3)) / 100;
    order = editor.updateOrder({ venda_id: sale.id, usuario_id: 1, versao: order.versao, motivo: 'Alterar quantidade', itens: [{ produto_id: 'P', quantidade: quantity }], pagamentos: [{ forma_pagamento: 'CREDITO_LOJA', valor: total }], primeiro_vencimento: '2099-01-31' });
    assert.equal(order.total_liquido, total);
    assert.equal(order.itens[0].desconto_base_centavos, 100);
    assert.equal(order.itens[0].quantidade_base_desconto, 3);
  }
  assert.equal(order.total_liquido, 29);
  assert.equal(db.prepare('SELECT quantidade_estoque q FROM produtos').get().q, 97);
  assert.deepEqual(db.pragma('foreign_key_check'), []);
});

test('proporção monetária arredonda uma vez mesmo se o produto intermediário exceder a precisão', () => {
  assert.equal(proportionalDiscount(1, 2, 1), 1);
  assert.equal(proportionalDiscount(100, 3, 3), 100);
  assert.equal(proportionalDiscount(Number.MAX_SAFE_INTEGER, 3, 3), Number.MAX_SAFE_INTEGER);
  assert.throws(() => proportionalDiscount(Number.MAX_SAFE_INTEGER, 1, 2), /limite/);
});

test('cache de categorias acompanha a conexão e não permite alterar objetos armazenados', () => {
  const { db } = fixture();
  const first = new CategoryService(db);
  first.listCategories()[0].nome = 'Mutado';
  assert.equal(first.listCategories()[0].nome, 'Integridade');
  const other = getDatabase(':memory:');
  const second = new CategoryService(other);
  second.createCategory({ nome: 'Outro banco' });
  assert.deepEqual(second.listCategories().map(category => category.nome), ['Outro banco']);
  second.createCategory({ nome: 'Categoria nova' });
  assert.equal(second.listCategories().length, 2);
});
