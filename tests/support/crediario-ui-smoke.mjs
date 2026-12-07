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

    // Testa validação de valor acima do saldo (R$ 200 > R$ 160)
    const input = document.getElementById('avulsoValorInput');
    input.value = '200';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const blockedOverBalance = document.getElementById('btnConfirmarAvulso').disabled && !document.getElementById('receberAvulsoAlert').classList.contains('hidden');

    // Agora informa R$ 100,00 -> deve simular 3 parcelas afetadas (2 quitadas + 1 abatida)
    input.value = '100';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const previewRows = document.querySelectorAll('#avulsoPreviewList .avulso-preview-row').length;
    const summaryText = document.getElementById('avulsoPreviewSummary').textContent;
    document.getElementById('avulsoFormaPagamento').value = 'PIX';
    document.getElementById('avulsoObservacaoInput').value = 'Pagamento avulso teste UI';

    await submitReceberAvulso(new Event('submit'));

    const closedAfterSubmit = modal.classList.contains('hidden');
    const saldoResumo = document.getElementById('parcelasResumoSaldo').textContent;
    const countRecebimentos = document.getElementById('countRecebimentosCliente').textContent;
    const firstOpenRowText = document.querySelector('#parcelasClienteBody tr[data-group-row-key]')?.textContent || '';

    return {
      isOpen,
      blockedOverBalance,
      previewRows,
      summaryText,
      closedAfterSubmit,
      saldoResumo,
      countRecebimentos,
      firstOpenRowHasRemaining60: firstOpenRowText.includes('60,00') && firstOpenRowText.includes('20,00')
    };
  })()`);

  assert.equal(uiAvulso.isOpen, true);
  assert.equal(uiAvulso.blockedOverBalance, true);
  assert.equal(uiAvulso.previewRows, 3);
  assert.ok(uiAvulso.summaryText.includes('Quitará 2') && uiAvulso.summaryText.includes('abaterá 1'), uiAvulso.summaryText);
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
  assert.deepEqual(db.pragma('foreign_key_check'), []);

  console.log('CREDIARIO_UI_SMOKE_OK');
}
