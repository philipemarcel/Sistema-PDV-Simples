import fs from 'node:fs';
let client=fs.readFileSync('src/services/clientService.js','utf8');
client=client.replace('const countSql = `SELECT COUNT(*) as total FROM clientes c ${whereClause}`;', "const countSql = `SELECT COUNT(*) as total, COALESCE(SUM((SELECT SUM(pc.valor) FROM parcelas_credito pc JOIN vendas v ON v.id=pc.venda_id WHERE pc.cliente_id=c.id AND pc.status IN ('PENDENTE','ATRASADA') AND v.status='CONCLUIDA')),0) as saldo_devedor_total FROM clientes c ${whereClause}`;");
client=client.replace('const { total } = this.db.prepare(countSql).get(...params);','const { total, saldo_devedor_total } = this.db.prepare(countSql).get(...params);');
client=client.replace('      clientes,','      clientes,\n      metricas: {total_clientes: total, saldo_devedor_total: Math.round(saldo_devedor_total * 100)/100},');
client=client.replaceAll("pc.status IN ('PENDENTE', 'ATRASADA')", "pc.status IN ('PENDENTE', 'ATRASADA') AND EXISTS (SELECT 1 FROM vendas completed WHERE completed.id=pc.venda_id AND completed.status='CONCLUIDA')");
client=client.replace("const conditions = ['pc.cliente_id = ?'];", "const conditions = ['pc.cliente_id = ?', \"v.status = 'CONCLUIDA'\"];");
fs.writeFileSync('src/services/clientService.js',client);
let html=fs.readFileSync('public/index.html','utf8');
html=html.replace('    let loadedClientes = [];','    let loadedClientes = [];\n    let currentClientPage = 1;');
html=html.replace('    async function loadClientes() {','    async function loadClientes(page = 1) {');
html=html.replace('window.api.getClientes({ busca, ativo: 1 }, token)','window.api.getClientes({ busca, ativo: 1, page, limit: 50 }, token)');
html=html.replace('        renderClientesTable(loadedClientes);', `        renderClientesTable(loadedClientes);
        currentClientPage = res.paginacao?.page || 1;
        let pager = document.getElementById('clientesPagination');
        if (!pager) {
          pager = document.createElement('div'); pager.id = 'clientesPagination';
          pager.style.cssText = 'display:flex;gap:12px;align-items:center;justify-content:flex-end;padding:12px';
          document.getElementById('clientesTableBody').closest('table').parentElement.appendChild(pager);
        }
        const pages = res.paginacao?.total_pages || 1;
        pager.innerHTML = '<button type="button" class="btn-action-secondary" onclick="loadClientes(currentClientPage-1)" '+(currentClientPage<=1?'disabled':'')+'>Anterior</button><span>Página '+currentClientPage+' de '+pages+'</span><button type="button" class="btn-action-secondary" onclick="loadClientes(currentClientPage+1)" '+(currentClientPage>=pages?'disabled':'')+'>Próxima</button>';`);
html=html.replace("document.getElementById('kpiTotalClientes').textContent = loadedClientes.length;", "document.getElementById('kpiTotalClientes').textContent = res.metricas?.total_clientes ?? res.paginacao?.total ?? loadedClientes.length;");
html=html.replace('const totalDevedor = loadedClientes.reduce((acc, c) => acc + (c.saldo_devedor || 0), 0);','const totalDevedor = res.metricas?.saldo_devedor_total ?? loadedClientes.reduce((acc, c) => acc + (c.saldo_devedor || 0), 0);');
html=html.replace('if (isNaN(valor_desconto) || valor_desconto <= 0) {', "if (isNaN(valor_desconto) || valor_desconto <= 0 || (tipo_desconto === 'PORCENTAGEM' && valor_desconto > 100)) {");
html=html.replace("showAlert('newPromoAlert', 'Informe um valor de desconto válido maior que zero.');", "showAlert('newPromoAlert', 'Informe um desconto positivo; percentuais não podem exceder 100%.');");
// Keep just the final, guarded implementations of the advanced payment wrappers.
const wrapperStart=html.indexOf('    // Patch selectPaymentMethod para novos métodos');
const wrapperEnd=html.indexOf('    // ============================================================================\n    // MÓDULO DE PERSONALIZAÇÃO',wrapperStart);
if(wrapperStart<0||wrapperEnd<0)throw new Error('Wrapper anchors missing');
html=html.slice(0,wrapperStart)+html.slice(wrapperEnd);
html=html.replace("          const paga = p.status === 'PAGA';", "          const cancelada = p.status === 'CANCELADA';\n          const paga = p.status === 'PAGA';");
html=html.replace('          if (paga) {\n            statusBadge', "          if (cancelada) {\n            statusBadge = '<span class=\"badge-payment\">Cancelada</span>';\n          } else if (paga) {\n            statusBadge");
html=html.replace('${!paga ? `<button','${!paga && !cancelada ? `<button');
const allowed={
  abrirMovimentacaoEstoqueDeVg:'[p.id]',abrirEdicaoProdutoDeVg:'[p.id]',openEditProductModal:'[p.id]',openStockModal:'[p.id,p.nome]',deleteProduct:'[p.id,p.nome]',removePromotionProduct:'[p.id]',openPasswordModal:'[u.id,u.username]',confirmarInativarUsuario:'[u.id,u.username]',confirmarExcluirUsuario:'[u.id,u.username]'};
const lines=html.split('\n');
for(let i=0;i<lines.length;i++) for(const [name,args] of Object.entries(allowed)) {
  const prefix='onclick="'+name+'(';
  const start=lines[i].indexOf(prefix);
  if(start<0)continue;
  const end=lines[i].indexOf(')"',start);
  if(end<0)throw new Error('Invalid inline handler: '+name);
  lines[i]=lines[i].slice(0,start)+'data-ui-action="'+name+'" data-ui-args="${escapeHtml(JSON.stringify('+args+'))}"'+lines[i].slice(end+2);
}
html=lines.join('\n');
const listeners=html.indexOf('<script>');
const listenerCode=`<script>
    const safeUiActions = new Set(${JSON.stringify(Object.keys(allowed))});
    document.addEventListener('click', (event) => {
      const button = event.target.closest('[data-ui-action]');
      if (!button || !safeUiActions.has(button.dataset.uiAction)) return;
      const handler = window[button.dataset.uiAction];
      if (typeof handler === 'function') handler(...JSON.parse(button.dataset.uiArgs));
    });`;
html=html.slice(0,listeners)+html.slice(listeners).replace('<script>',listenerCode);
html=html.replaceAll('alt="${p.nome}"','alt="${escapeHtml(p.nome)}"');
// Mark legacy cost estimates where the user reads the financial report.
html=html.replace('        const m = res.metricas || {};', `        const m = res.metricas || {};
        let costNotice = document.getElementById('historicalCostNotice');
        if (!costNotice) {
          costNotice = document.createElement('div'); costNotice.id = 'historicalCostNotice';
          costNotice.className = 'alert hidden';
          document.getElementById('reportPeriodSelect')?.parentElement?.appendChild(costNotice);
        }
        costNotice.textContent = m.itens_custo_historico_estimado ? 'Este período inclui custos estimados de vendas antigas. O custo original desses itens não foi registrado.' : '';
        costNotice.classList.toggle('hidden',!m.itens_custo_historico_estimado);`);
fs.writeFileSync('public/index.html',html);
