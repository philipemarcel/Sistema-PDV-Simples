import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import Database from 'better-sqlite3';
import { getDatabase, closeDatabase } from '../src/config/database.js';
import { seedUsers } from '../src/db/seed.js';
import { AuthService } from '../src/services/authService.js';
import { ProductService } from '../src/services/productService.js';

const root = path.resolve('C:/Users/phil/Documents/Nova pasta');
const out = {};
try {
  const real = new Database(path.join(root, 'pdv.db'), {readonly:true, fileMustExist:true});
  out.databaseReadOnly = {
    integrity: real.pragma('integrity_check'),
    foreignKeyErrors: real.pragma('foreign_key_check').length,
    counts: Object.fromEntries(['usuarios','categorias','produtos','vendas','itens_venda','parcelas_credito'].map(t=>[t,real.prepare(`SELECT COUNT(*) AS count FROM ${t}`).get().count]))
  };
  real.close();
} catch (error) {out.databaseReadOnly = {error:error.message};}

const db = getDatabase(':memory:');
seedUsers(db);
const auth = new AuthService(db);
const main = fs.readFileSync(path.join(root,'main.js'),'utf8');
const start = main.indexOf('let currentSessionUser = null;');
const end = main.indexOf('/**',start);
const context = vm.createContext({authService:auth,console:{warn(){}}});
vm.runInContext(main.slice(start,end),context);
context.validToken = auth.login('admin','admin123').token;
out.invalidTokenBeforeSession = vm.runInContext("getUserFromToken('invalid')",context);
vm.runInContext('getUserFromToken(validToken)',context);
out.invalidTokenAfterAdminSession = vm.runInContext("requireAdmin('invalid').cargo",context);
out.noTokenAfterAdminSession = vm.runInContext('requireAdmin(null).cargo',context);
db.prepare('UPDATE usuarios SET ativo = 0 WHERE username = ?').run('admin');
out.disabledUserStillAuthorized = vm.runInContext('requireAdmin(validToken).cargo',context);
db.prepare('UPDATE usuarios SET ativo = 1 WHERE username = ?').run('admin');
const category = db.prepare('INSERT INTO categorias(nome) VALUES (?)').run('Audit');
const products = new ProductService(db);
products.createProduct({id:'AUDIT-ITEM',nome:'Audit item',categoria_id:category.lastInsertRowid,preco_custo:4,preco_venda:10,quantidade_estoque:5,usuario_id:1});
out.cashierCostDisclosure = {
  list:products.listProducts({},'CAIXA').produtos[0].preco_custo,
  detail:products.getProductById('AUDIT-ITEM','CAIXA').preco_custo,
  overview:products.getStockOverview().totais.custo_total,
  metricsPresent: 'metricas_estoque' in products.listProducts({},'ADMIN')
};
closeDatabase();

const legacyPath=path.join(root,'audit_tmp',`legacy-migration-${Date.now()}.db`);
const legacy=new Database(legacyPath);
let schema=fs.readFileSync(path.join(root,'src/db/schema.sql'),'utf8');
schema=schema.replace('    operador_nome TEXT,','');
legacy.exec(schema);
seedUsers(legacy);
legacy.prepare(`INSERT INTO vendas(usuario_id,total_bruto,total_acrescimo,acrescimo_cartao,acrescimo_loja,total_liquido,forma_pagamento) VALUES(1,100,50,40,10,150,'CARTAO_CREDITO')`).run();
out.migrationBefore=legacy.prepare('SELECT acrescimo_cartao,acrescimo_loja,total_acrescimo FROM vendas').get();
legacy.close();
const migrated=getDatabase(legacyPath);
out.migrationAfter=migrated.prepare('SELECT acrescimo_cartao,acrescimo_loja,total_acrescimo FROM vendas').get();
closeDatabase();
fs.writeFileSync(path.join(root,'audit_tmp','root-evidence.json'),JSON.stringify(out,null,2));
console.log(JSON.stringify(out,null,2));
