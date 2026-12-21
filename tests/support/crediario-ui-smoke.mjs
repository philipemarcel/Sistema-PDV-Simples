import assert from 'node:assert/strict';
import { getDatabase } from '../../src/config/database.js';
import { seedUsers } from '../../src/db/seed.js';
import { ClientService } from '../../src/services/clientService.js';
import { ProductService } from '../../src/services/productService.js';
import { SaleService } from '../../src/services/saleService.js';

function isoOffsetDays(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function runTests(win) {
  const db = getDatabase();
  seedUsers(db);

  const cat = db.prepare("INSERT INTO categorias(nome) VALUES('UI Crediário')").run().lastInsertRowid;
  const products = new ProductService(db);
  products.createProduct({ id: 'UI1', nome: 'Calça Jeans', categoria_id: cat, quantidade_estoque: 20, preco_venda: 50, preco_custo: 20, usuario_id: 1 });
  products.createProduct({ id: 'UI2', nome: 'Camisa Social', categoria_id: cat, quantidade_estoque: 20, preco_venda: 30, preco_custo: 10, usuario_id: 1 });

  const clients = new ClientService(db);
  const sales = new SaleService(db);
  const maria = clients.createClient({ nome: 'Maria Agrupada', telefone: '11999998888' });

  const due1 = isoOffsetDays(2);
  const due2 = isoOffsetDays(32);

  // 2 vendas distintas com parcelas vencendo nos mesmos dias (due1: 50 + 30 = 80; due2: 50 + 30 = 80)
  const v1 = sales.createSale({ usuario_id: 1, cliente_id: maria.id, itens: [{ produto_id: 'UI1', quantidade: 2 }], forma_pagamento: 'CREDITO_LOJA', parcelas: 2 });
  const v2 = sales.createSale({ usuario_id: 1, cliente_id: maria.id, itens: [{ produto_id: 'UI2', quantidade: 2 }], forma_pagamento: 'CREDITO_LOJA', parcelas: 2 });
  db.prepare('UPDATE parcelas_credito SET data_vencimento = ? WHERE venda_id IN (?, ?) AND numero_parcela = 1').run(due1, v1.id, v2.id);
  db.prepare('UPDATE parcelas_credito SET data_vencimento = ? WHERE venda_id IN (?, ?) AND numero_parcela = 2').run(due2, v1.id, v2.id);

  // 1. Login + verificação de agrupamento nos Lembretes e na aba Parcelas do Cliente
  const uiGrouped = await win.webContents.executeJavaScript(`(async () => {
    const login = await window.api.login({ username: 'admin', senha: 'admin123' });
    if (!login.sucesso) throw new Error(login.erro);
    authToken = login.dados.token;
    localStorage.setItem('pdv_token', authToken);
    currentUser = login.dados.usuario;

    await loadLembretesVencimento();
    const lembreteMainRows = document.querySelectorAll('#lembretesTableBody tr[data-group-row-key]').length;
    const lembreteToggle = document.querySelector('#lembretesTableBody .parcela-group-toggle-btn');
    const lembreteDetailBefore = document.querySelector('#lembretesTableBody .parcela-group-detail-row')?.classList.contains('hidden');
    lembreteToggle.click();
    const lembreteDetailAfter = document.querySelector('#lembretesTableBody .parcela-group-detail-row')?.classList.contains('hidden');
    const lembreteSubRows = document.querySelectorAll('#lembretesTableBody .parcela-detail-subtable tbody tr').length;

    await openClienteDetalhe(${maria.id}, 'parcelas');
    const clienteMainRows = document.querySelectorAll('#parcelasClienteBody tr[data-group-row-key]').length;
    const clienteFirstRowText = document.querySelector('#parcelasClienteBody tr[data-group-row-key]')?.textContent || '';
    const clienteToggle = document.querySelector('#parcelasClienteBody .parcela-group-toggle-btn');
    clienteToggle.click();
    const expandedClienteDetail = document.querySelector('#parcelasClienteBody .parcela-group-detail-row:not(.hidden)');
    const clienteDetailVisible = Boolean(expandedClienteDetail);
    const clienteSubRows = expandedClienteDetail ? expandedClienteDetail.querySelectorAll('.parcela-detail-subtable tbody tr').length : 0;

    return {
      lembreteMainRows,
      lembreteDetailBefore,
      lembreteDetailAfter,
      lembreteSubRows,
      clienteMainRows,
      hasGroupedLabel: clienteFirstRowText.includes('2 parcelas agrupadas') && clienteFirstRowText.includes('80,00'),
      clienteDetailVisible,
      clienteSubRows
    };
  })()`);

  assert.deepEqual(uiGrouped, {
    lembreteMainRows: 1,
    lembreteDetailBefore: true,
    lembreteDetailAfter: false,
    lembreteSubRows: 2,
    clienteMainRows: 2,
    hasGroupedLabel: true,
    clienteDetailVisible: true,
    clienteSubRows: 2
  });

  // 2. Receber valor avulso MAIOR (R$ 100,00): quita as 2 parcelas de due1 (R$ 80) e desconta R$ 20 da 1ª parcela de due2!
  const uiAvulso = await win.webContents.executeJavaScript(`(async () => {
    await openReceberAvulsoModal(${maria.id});
    const modal = document.getElementById('receberAvulsoModal');
    const isOpen = !modal.classList.contains('hidden');

    // Testa validação de valor acima do saldo (R$ 200 > R$ 160) + botão de recuperação 1-clique
    const input = document.getElementById('avulsoValorInput');
    input.value = '200';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const blockedOverBalance = document.getElementById('btnConfirmarAvulso').disabled && !document.getElementById('receberAvulsoAlert').classList.contains('hidden');
    const hasFixButton = Boolean(document.querySelector('#receberAvulsoAlert .avulso-alert-fix-btn'));

    // Testa seleção de forma de pagamento por pill (1 clique)
    document.querySelector('#avulsoPaymentPills [data-avulso-method="PIX"]').click();
    const pixSelected = document.getElementById('avulsoFormaPagamento').value === 'PIX' &&
      document.querySelector('#avulsoPaymentPills [data-avulso-method="PIX"]').classList.contains('selected');

    // Agora informa R$ 100,00 -> deve simular 3 parcelas afetadas (2 quitadas + 1 abatida), barra de progresso e CTA dinâmico
    input.value = '100';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const previewRows = document.querySelectorAll('#avulsoPreviewList .avulso-preview-row').length;
    const summaryText = document.getElementById('avulsoPreviewSummary').textContent;
    const ctaText = document.getElementById('btnConfirmarAvulsoText').textContent;
    const progressText = document.getElementById('avulsoProgressLabel').textContent;
    const obsWidth = document.getElementById('avulsoObservacaoInput').getBoundingClientRect().width;
    document.getElementById('avulsoObservacaoInput').value = 'Pagamento avulso teste UI';

    await submitReceberAvulso(new Event('submit'));

    const closedAfterSubmit = modal.classList.contains('hidden');
    const saldoResumo = document.getElementById('parcelasResumoSaldo').textContent;
    const countRecebimentos = document.getElementById('countRecebimentosCliente').textContent;
    const firstOpenRowText = document.querySelector('#parcelasClienteBody tr[data-group-row-key]')?.textContent || '';

    return {
      isOpen,
      blockedOverBalance,
      hasFixButton,
      pixSelected,
      previewRows,
      summaryText,
      ctaText,
      progressText,
      obsWidth,
      closedAfterSubmit,
      saldoResumo,
      countRecebimentos,
      firstOpenRowHasRemaining60: firstOpenRowText.includes('60,00') && firstOpenRowText.includes('20,00')
    };
  })()`);

  assert.equal(uiAvulso.isOpen, true);
  assert.equal(uiAvulso.blockedOverBalance, true);
  assert.equal(uiAvulso.hasFixButton, true);
  assert.equal(uiAvulso.pixSelected, true);
  assert.equal(uiAvulso.previewRows, 3);
  assert.ok(uiAvulso.summaryText.includes('Quitará 2') && uiAvulso.summaryText.includes('abaterá 1'), uiAvulso.summaryText);
  assert.equal(uiAvulso.ctaText, 'Confirmar R$ 100,00');
  assert.equal(uiAvulso.progressText, '63% do saldo');
  assert.ok(uiAvulso.obsWidth >= 400, `Observação deveria ocupar a largura total, recebeu ${uiAvulso.obsWidth}px`);
  assert.equal(uiAvulso.closedAfterSubmit, true);
  assert.equal(uiAvulso.saldoResumo, 'R$ 60,00');
  assert.equal(uiAvulso.countRecebimentos, '1');
  assert.equal(uiAvulso.firstOpenRowHasRemaining60, true);
  assert.equal(clients.getClientById(maria.id).saldo_devedor, 60);

  // 3. Dar baixa agrupada no vencimento restante (due2, 2 parcelas restando R$ 60,00)
  const uiBatchPay = await win.webContents.executeJavaScript(`(async () => {
    const btnBaixaGrupo = [...document.querySelectorAll('#parcelasClienteBody button')].find(b => b.textContent.includes('Dar Baixa (2)'));
    if (!btnBaixaGrupo) throw new Error('Botão Dar Baixa (2) não encontrado');
    btnBaixaGrupo.click();

    const confirmModal = document.getElementById('confirmModal');
    const confirmOpened = !confirmModal.classList.contains('hidden');
    document.getElementById('confirmModalOkBtn').click();

    for (let i = 0; i < 100; i++) {
      if (document.getElementById('parcelasResumoSaldo').textContent === 'R$ 0,00') break;
      await new Promise(r => setTimeout(r, 25));
    }

    return {
      confirmOpened,
      saldoFinal: document.getElementById('parcelasResumoSaldo').textContent,
      btnAvulsoDisabled: document.getElementById('btnOpenReceberAvulso').disabled
    };
  })()`);

  assert.deepEqual(uiBatchPay, {
    confirmOpened: true,
    saldoFinal: 'R$ 0,00',
    btnAvulsoDisabled: true
  });
  assert.equal(clients.getClientById(maria.id).saldo_devedor, 0);

  // 4. Estorno direto pelo Crediário do Cliente (R$ 100 com R$ 30 pagos) + sincronização com Histórico de Vendas + confirmação de restituição
  const v3 = sales.createSale({
    usuario_id: 1,
    cliente_id: maria.id,
    itens: [{ produto_id: 'UI1', quantidade: 2 }],
    forma_pagamento: 'CREDITO_LOJA',
    parcelas: 2
  });
  clients.receiveAvulsoPayment({ cliente_id: maria.id, valor: 30, usuario_id: 1, forma_pagamento: 'PIX', observacao: 'Adiantamento antes do estorno' });
  assert.equal(clients.getClientById(maria.id).saldo_devedor, 70);

  const uiRefundSync = await win.webContents.executeJavaScript(`(async () => {
    // Carrega Relatórios (Histórico de Vendas) antes para confirmar sincronização ao estornar no Crediário
    await loadReports('todos', 1);
    await openClienteDetalhe(${maria.id}, 'historico');

    const btnEstornarCliente = document.querySelector('#historicoClienteBody button[data-credit-refund="${v3.id}"]');
    if (!btnEstornarCliente) throw new Error('Botão Estornar não encontrado no Histórico do Cliente');

    await openRefundModal(${v3.id}, 100, 'CREDITO_LOJA', { origem: 'CREDIARIO_CLIENTE' });
    const refundModal = document.getElementById('sudoRefundModal');
    const refundOpened = !refundModal.classList.contains('hidden');
    const zIndexOk = Number(getComputedStyle(refundModal).zIndex) > Number(getComputedStyle(document.getElementById('clienteDetalhePanel')).zIndex);
    const kpiDivida = document.getElementById('refundKpiDivida').textContent;
    const kpiRestituir = document.getElementById('refundKpiRestituir').textContent;

    document.getElementById('refundMotivo').value = 'Estorno via crediário teste UI';
    document.getElementById('refundAdminPassword').value = 'admin123';
    document.getElementById('sudoRefundForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    for (let i = 0; i < 120; i++) {
      if (refundModal.classList.contains('hidden') && document.querySelector('#historicoClienteBody button[data-credit-restituir="${v3.id}"]')) break;
      await new Promise(r => setTimeout(r, 25));
    }

    const clienteHistText = document.getElementById('historicoClienteBody').textContent;
    const clienteHeaderSub = document.getElementById('clienteDetalheSubtitle').textContent;
    const vendasHistText = document.getElementById('salesTableBody').textContent;
    const hasFriendlyCrediarioLabel = clienteHistText.includes('Crediário (2x)') && !clienteHistText.includes('CREDITO_LOJA');
    const histScrollEl = document.getElementById('subTabHistorico');
    const histNoOverflow = histScrollEl.scrollWidth <= histScrollEl.clientWidth + 2;

    // Testa filtro rápido "A restituir" na lista principal de Clientes
    await loadClientes(1);
    setClientesFilter('restituir');
    const filteredRestituirCount = document.querySelectorAll('#clientesTableBody tr').length;
    setClientesFilter('todos');

    // Agora confirma a restituição de R$ 30 via PIX diretamente pelo botão Restituir do cliente
    await openConfirmRestituicaoModal(${v3.id});
    const restModal = document.getElementById('confirmRestituicaoModal');
    const restOpened = !restModal.classList.contains('hidden');
    const saldoPendenteModal = document.getElementById('restituicaoSaldoPendente').textContent;
    selectConfirmRestituicaoMethod('PIX');
    document.getElementById('restituicaoReferenciaInput').value = 'PIX-UI-30';
    document.getElementById('restituicaoAdminPassword').value = 'admin123';
    document.getElementById('confirmRestituicaoForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    for (let i = 0; i < 120; i++) {
      if (restModal.classList.contains('hidden') && document.getElementById('historicoClienteBody').textContent.includes('Restituído R$ 30,00')) break;
      await new Promise(r => setTimeout(r, 25));
    }

    return {
      refundOpened,
      zIndexOk,
      kpiDivida,
      kpiRestituir,
      hasFriendlyCrediarioLabel,
      histNoOverflow,
      filteredRestituirCount,
      clienteHistShowsPendente: clienteHistText.includes('ESTORNADA') && clienteHistText.includes('Restituir R$ 30,00'),
      clienteHeaderShowsRestituir: clienteHeaderSub.includes('A restituir: R$ 30,00'),
      vendasHistSyncedPendente: vendasHistText.includes('#${v3.id}') && vendasHistText.includes('ESTORNADA') && vendasHistText.includes('Restituir R$ 30,00'),
      restOpened,
      saldoPendenteModal,
      clienteHistSyncedConcluida: document.getElementById('historicoClienteBody').textContent.includes('Restituído R$ 30,00'),
      vendasHistSyncedConcluida: document.getElementById('salesTableBody').textContent.includes('Restituído R$ 30,00')
    };
  })()`);

  assert.deepEqual(uiRefundSync, {
    refundOpened: true,
    zIndexOk: true,
    kpiDivida: 'R$ 70,00',
    kpiRestituir: 'R$ 30,00',
    hasFriendlyCrediarioLabel: true,
    histNoOverflow: true,
    filteredRestituirCount: 1,
    clienteHistShowsPendente: true,
    clienteHeaderShowsRestituir: true,
    vendasHistSyncedPendente: true,
    restOpened: true,
    saldoPendenteModal: 'R$ 30,00',
    clienteHistSyncedConcluida: true,
    vendasHistSyncedConcluida: true
  });
  assert.equal(clients.getClientById(maria.id).saldo_devedor, 0);
  assert.equal(clients.getClientById(maria.id).total_a_restituir, 0);
  assert.deepEqual(db.pragma('foreign_key_check'), []);

  console.log('CREDIARIO_UI_SMOKE_OK');
}
