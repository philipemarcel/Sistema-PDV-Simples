// Read-only reproductions: actual UI/service source, fake databases and mocked APIs.
// Run from any directory: node audit_tmp/ui_ipc/reproduce_ui_ipc.mjs
// This script never opens pdv.db, starts Electron, invokes real IPC, or writes files.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (relative) => fs.readFileSync(path.join(projectRoot, relative), 'utf8');
const html = read('public/index.html');
const serviceCode = (relative, className) => read(relative)
  .replace(/^import .*;\r?\n/, '')
  .replace(`export class ${className}`, `class ${className}`);
const extractUi = (start, end) => {
  const a = html.indexOf(start);
  const b = html.indexOf(end, a);
  if (a < 0 || b < a) throw new Error(`Source anchors not found: ${start}`);
  return html.slice(a, b);
};
const results = [];

// 1. Invalid promotion edit deletes the existing promotion in the UI fallback.
{
  const calls = [];
  const record = { id: 1, nome: 'Promo original', tipo_alvo: 'PRODUTO', alvo_id: 'ABC', tipo_desconto: 'PORCENTAGEM', valor_desconto: 10 };
  let deleted = false;
  const fakeDb = { prepare(sql) { return {
    get() { return !deleted ? record : undefined; },
    run() { if (sql.startsWith('DELETE')) { deleted = true; return { changes: 1 }; } throw new Error('Unexpected mutating query'); },
    all() { return [record]; }
  }; } };
  const ctx = vm.createContext({ console, FormData, URLSearchParams, authToken: 'audit-token', localStorage: { getItem() { return 'audit-token'; } }, fakeDb, window: { api: {} } });
  const handle = extractUi('    async function handleIpcRequest(', '    async function apiRequest(');
  vm.runInContext(serviceCode('src/services/promotionService.js', 'PromotionService') + '\nglobalThis.svc=new PromotionService(fakeDb);' + handle, ctx);
  for (const [apiName, method] of [['updatePromocao', 'updatePromotion'], ['deletePromocao', 'deletePromotion'], ['createPromocao', 'createPromotion']]) {
    ctx.window.api[apiName] = async (data) => {
      calls.push(apiName);
      try { return { sucesso: true, promocao: ctx.svc[method](data) }; }
      catch (e) { return { sucesso: false, erro: e.message }; }
    };
  }
  try { await ctx.handleIpcRequest('/api/promocoes/1', { method: 'PUT', body: { ...record, valor_desconto: 101 } }); }
  catch (e) { results.push({ scenario: 'promotion_invalid_edit_deletes_original', error: e.message, calls, originalDeleted: deleted }); }
}

// 2. Successful manual stock operation has an incompatible UI response shape.
{
  let stock = 10;
  const writes = [];
  const fakeDb = { transaction(fn) { return fn; }, prepare(sql) { return {
    get() { return { id: 'TEST', nome: 'Produto teste', quantidade_estoque: stock }; },
    run(...args) { writes.push(sql.includes('UPDATE produtos') ? 'UPDATE' : 'INSERT'); if (sql.includes('UPDATE produtos')) stock = args[0]; }
  }; } };
  const ctx = vm.createContext({ console, fakeDb });
  vm.runInContext(serviceCode('src/services/productService.js', 'ProductService') + '\nglobalThis.svc=new ProductService(fakeDb);', ctx);
  const result = ctx.svc.moveStock({ produto_id: 'TEST', tipo: 'ENTRADA_MANUAL', quantidade: 2, motivo: 'auditoria em memoria', usuario_id: 1 });
  const ipcResult = { sucesso: true, ...result };
  try { const displayed = ipcResult.movimentacao.quantidade_nova; void displayed; }
  catch (e) { results.push({ scenario: 'stock_success_then_ui_error', stockAfterService: stock, persistedActions: writes, ipcKeys: Object.keys(ipcResult), uiError: e.message }); }
}

// 3. The media protocol's path decoding escapes its root. No file is accessed.
{
  const requestUrl = new URL('media://app/%2e%2e%2foutside.txt').href;
  let clean = requestUrl.replace(/^media:\/\/?/, '');
  if (clean.startsWith('app/')) clean = clean.substring(4);
  clean = decodeURIComponent(clean).replace(/^[/\\]+/, '');
  const base = 'C:\\Audit\\Project';
  const resolved = path.win32.join(base, clean);
  results.push({ scenario: 'media_path_traversal_without_file_access', requestUrl, decoded: clean, resolved, outsideBase: !resolved.startsWith(base + path.win32.sep) });
}

// 4. Double submission enters the actual UI function twice before a response.
{
  const calls = [];
  const ctx = vm.createContext({
    console, document: { getElementById() { return { value: '', style: {} }; } },
    hideAlert() {}, showAlert() {}, checkoutClienteId: 1, selectedPayment: 'CARTAO_DEBITO',
    getCartTotals() { return { subtotal: 10, totalDesc: 0, baseLiquido: 10 }; },
    posCart: [{ produto_id: 'TEST', quantidade: 1 }],
    calculateItemPromoDiscount() { return { descontoUnit: 0 }; },
    apiRequest(endpoint, options) { calls.push({ endpoint, payload: options.body }); return new Promise(() => {}); }
  });
  vm.runInContext(extractUi('    async function submitSale(', '    function startNewSale('), ctx);
  ctx.submitSale(); ctx.submitSale();
  results.push({ scenario: 'double_sale_submission', requestCount: calls.length, identicalPayloads: JSON.stringify(calls[0].payload) === JSON.stringify(calls[1].payload), requests: calls });
}

// 5. HTML escaping does not escape JavaScript arguments in inline handlers.
{
  const ctx = vm.createContext({ enviarLembreteWhatsApp() {}, auditMarker: 0 });
  vm.runInContext(extractUi('    function escapeClienteHtml(', '    async function searchClienteForCheckout('), ctx);
  const decodeHtml = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const buildHandler = (name) => `enviarLembreteWhatsApp("5511999999999", "${ctx.escapeClienteHtml(name)}", 10, "14/10/2026", "1/1", false)`;
  const brokenHandler = decodeHtml(buildHandler('Ana "Maria"'));
  try { new vm.Script(brokenHandler); }
  catch (e) { results.push({ scenario: 'quoted_customer_name_breaks_handler', handler: brokenHandler, error: e.message }); }
  const injectedHandler = decodeHtml(buildHandler('");globalThis.auditMarker=1;//'));
  vm.runInContext(injectedHandler, ctx);
  results.push({ scenario: 'stored_customer_name_script_injection', decodedHandler: injectedHandler, harmlessAuditMarker: ctx.auditMarker });
}

// 6. Common product names with double quotes break generated HTML attributes.
{
  const rows = [];
  const tbody = { innerHTML: '', appendChild(row) { rows.push(row); } };
  const thead = { innerHTML: '' };
  const ctx = vm.createContext({ document: { getElementById(id) { return id === 'productsTableBody' ? tbody : thead; }, createElement() { return { style: {} }; } }, currentUser: { cargo: 'ADMIN' }, resolveImgSrc: (x) => x, AppIcons: {} });
  vm.runInContext(extractUi('    function renderProductsTable(', '    function openNewProductModal('), ctx);
  ctx.renderProductsTable([{ id: 'TEST', nome: 'Camiseta "M"', categoria_nome: 'Geral', quantidade_estoque: 10, ativo: 1, preco_custo: 2, preco_venda: 5 }]);
  results.push({ scenario: 'quoted_product_name_breaks_attribute', stockButton: rows[0].innerHTML.match(/onclick="openStockModal[^\n]+/)[0] });
}

console.log(JSON.stringify({ scope: 'Read-only isolated reproductions. No Electron application or real database was opened.', results }, null, 2));
