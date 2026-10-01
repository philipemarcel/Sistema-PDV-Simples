const Database = require('better-sqlite3');
const db = new Database('pdv.db');

const sales = db.prepare(`
  SELECT id, forma_pagamento, total_bruto, total_desconto, total_acrescimo, total_liquido, status 
  FROM vendas 
  WHERE total_acrescimo > 0
`).all();

console.log('=== VENDAS COM ACRÉSCIMO ===');
console.log(JSON.stringify(sales, null, 2));

const pgtos = db.prepare(`
  SELECT vp.* 
  FROM venda_pagamentos vp 
  JOIN vendas v ON v.id = vp.venda_id 
  WHERE v.total_acrescimo > 0
`).all();

console.log('=== PAGAMENTOS DAS VENDAS COM ACRÉSCIMO ===');
console.log(JSON.stringify(pgtos, null, 2));
