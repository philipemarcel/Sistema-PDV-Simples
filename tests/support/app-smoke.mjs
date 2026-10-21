import assert from 'node:assert/strict';
import {getDatabase} from '../../src/config/database.js';
import {seedUsers} from '../../src/db/seed.js';
import {BackupService} from '../../src/services/backupService.js';
import {SystemManagerService} from '../../src/services/systemManagerService.js';
import {SaleService} from '../../src/services/saleService.js';
import {CreditOrderService} from '../../src/services/creditOrderService.js';
import {CategoryService} from '../../src/services/categoryService.js';
import {CustomizationService} from '../../src/services/customizationService.js';
export async function runTests(win) {
  const db=getDatabase(); seedUsers(db);
  new CustomizationService(db).saveThemeConfig({storeName:'Loja de teste',storeSubtitle:''});
  const identity=await win.webContents.executeJavaScript(`(async()=>{await loadAndApplyCustomTheme();return {name:document.getElementById('sidebarBrandName').textContent,subtitle:document.getElementById('sidebarBrandSub').textContent,title:document.title};})()`);
  assert.equal(identity.name,'Loja de teste');assert.equal(identity.subtitle,'');assert.ok(!identity.title.includes('Loja de teste Store'));
  const result=await win.webContents.executeJavaScript(`(async()=>{
    const check=result=>{if(!result.sucesso)throw new Error(result.erro);return result;};
    const login=check(await window.api.login({username:'admin',senha:'admin123'})).dados;
    authToken=login.token;currentUser=login.usuario;
    const category=check(await window.api.createCategoria({nome:'Smoke'},authToken)).categoria;
    check(await window.api.createProduto({id:'SMOKE',nome:'Produto "com aspas"',categoria_id:category.id,quantidade_estoque:5,preco_venda:10,preco_custo:4},authToken));
    const client=check(await window.api.createCliente({nome:'Cliente "com aspas"'},authToken)).cliente;
    posCart=[{produto_id:'SMOKE',nome:'Produto',categoria_id:category.id,preco_venda:10,quantidade:1,estoque_disponivel:5}];
    openCheckoutModal();selectCheckoutCliente(client);selectPaymentMethod('CREDITO_LOJA');
    document.getElementById('selectParcelasCredLoja').value='1';
    await Promise.all([submitSale(),submitSale()]);
    return {alert:document.getElementById('checkoutAlert').textContent};
  })()`);
  const sale=db.prepare('SELECT * FROM vendas').get();
  assert.ok(sale,JSON.stringify(result));
  assert.equal(db.prepare('SELECT COUNT(*) n FROM vendas').get().n,1);
  assert.equal(db.prepare('SELECT valor FROM parcelas_credito').get().valor,10);
  const escaping=await win.webContents.executeJavaScript(`(()=>{
    const sku="SKU"+String.fromCharCode(39)+"Q";
    posCart=[{produto_id:sku,nome:'<img id="unsafeName">',preco_venda:1.1,quantidade:3,estoque_disponivel:5}];
    renderPosCart();
    const injected=!!document.getElementById('unsafeName');
    document.querySelectorAll('#posCartTableBody [data-ui-action="updateCartItemQty"]')[1].click();
    const quantity=posCart[0].quantidade,total=getCartTotals().baseLiquido;
    posCart=[];renderPosCart();
    const original=window.enviarLembreteWhatsApp;let captured=null;
    window.enviarLembreteWhatsApp=(...args)=>{captured=args;};
    const name="Cliente"+String.fromCharCode(39)+');window.__unsafe=1;//';
    renderLembretesTable([{cliente_nome:name,cliente_telefone:'11999999999',dias_para_vencimento:0,status:'PENDENTE',data_vencimento:'2026-10-13',valor:10,numero_parcela:1,total_parcelas:1,venda_id:1,cliente_id:1}]);
    document.querySelector('[data-reminder]').click();
    window.enviarLembreteWhatsApp=original;
    return {injected,quantity,total,capturedName:captured?.[1],expectedName:name,unsafe:window.__unsafe};
  })()`);
  assert.equal(escaping.injected,false);
  assert.equal(escaping.quantity,4);assert.equal(escaping.total,4.4);
  assert.equal(escaping.capturedName,escaping.expectedName);assert.equal(escaping.unsafe,undefined);
  const payload=`INTEGRITY ' " <img data-integrity-xss src='data:,' onerror='window.__integridadeXss=1'>`;
  const unsafeCategory=new CategoryService(db).createCategory({nome:payload}).id;
  db.prepare('INSERT INTO produtos(id,nome,categoria_id,quantidade_estoque,preco_venda,imagem_path) VALUES(?,?,?,1,1,?)').run(payload,payload,unsafeCategory,`data:," onerror="window.__integridadeXss=1`);
  const catalogEscaping=await win.webContents.executeJavaScript(`(async()=>{
    window.__integridadeXss=0;
    const payload=${JSON.stringify(payload)};
    const toast=showToast(payload+String.fromCharCode(10)+'Segunda linha','info',10000,payload);
    const toastPreserved=toast.querySelector('.toast-title').textContent===payload&&toast.querySelector('.toast-message').textContent.includes(payload)&&toast.querySelectorAll('.toast-message br').length===1;
    await loadCategories();renderCategoriesList();
    const products=await window.api.getProdutos({},authToken);renderProductsTable(products.produtos);
    const productRow=[...document.querySelectorAll('#productsTableBody tr')].find(row=>row.textContent.includes('INTEGRITY'));
    const titlePreserved=productRow?.querySelector('td[title]')?.title===payload;
    const categoryPreserved=[...document.getElementById('newProdCategoria').options].some(option=>option.text===payload);
    renderPromotionsTable([{id:999,nome:payload,tipo_alvo:'PRODUTO',alvo_nome:payload,valor_desconto:5,tipo_desconto:'PORCENTAGEM',ativo:1}]);
    selectedPromoProducts=new Map([[payload,products.produtos.find(p=>p.id===payload)]]);renderSelectedPromotionProductsTable();
    document.getElementById('posProductSearch').value='INTEGRITY';searchProductsForPos();
    document.getElementById('promoProductSearch').value='INTEGRITY';searchProductsForPromotion();
    for(let attempt=0;attempt<100;attempt++){
      if(document.getElementById('posSearchResults').textContent.includes(payload)&&document.getElementById('promoSearchResults').textContent.includes(payload))break;
      await new Promise(resolve=>setTimeout(resolve,20));
    }
    await new Promise(resolve=>setTimeout(resolve,100));
    const roots=['productsTableBody','categoriesTableBody','promotionsTableBody','promoSelectedProductsTableBody','posSearchResults','promoSearchResults'];
    const preserved=Object.fromEntries(roots.map(id=>[id,document.getElementById(id).textContent.includes(payload)]));
    const injected=!!document.querySelector('[data-integrity-xss]')||window.__integridadeXss===1;
    selectedPromoProducts.clear();renderSelectedPromotionProductsTable();await loadPromotions();
    toast.remove();return {injected,titlePreserved,categoryPreserved,toastPreserved,preserved};
  })()`);
  assert.equal(catalogEscaping.injected,false,JSON.stringify(catalogEscaping));
  assert.equal(catalogEscaping.titlePreserved,true);
  assert.equal(catalogEscaping.categoryPreserved,true);
  assert.equal(catalogEscaping.toastPreserved,true);
  assert.ok(Object.values(catalogEscaping.preserved).every(Boolean),JSON.stringify(catalogEscaping));
  const edited=await win.webContents.executeJavaScript(`(async()=>{
    const load=loadClientes;window.__clientRefreshRelease=null;
    loadClientes=async(...args)=>{loadClientes=load;await new Promise(resolve=>window.__clientRefreshRelease=resolve);return load(...args);};
    await openCreditOrder(${sale.id});
    const modal=document.getElementById('creditOrderModal');
    if(modal.classList.contains('hidden'))throw Error('Editor não abriu');
    const input=modal.querySelector('[data-credit-quantity="SMOKE"]');input.value='2';input.dispatchEvent(new Event('input',{bubbles:true}));
    modal.querySelector('[data-credit-next="payments"]').click();modal.querySelector('[data-credit-complete]').click();modal.querySelector('[data-credit-review]').click();
    document.getElementById('creditOrderReason').value='Teste de edição no Electron';modal.querySelector('[data-credit-save]').click();
    for(let attempt=0;attempt<150;attempt++){if(modal.classList.contains('hidden'))return {saved:true};await new Promise(resolve=>setTimeout(resolve,20));}
    return {saved:false,error:document.getElementById('creditOrderAlert').textContent};
  })()`);
  assert.equal(edited.saved,true,JSON.stringify(edited));
  assert.equal(db.prepare('SELECT total_liquido FROM vendas WHERE id=?').get(sale.id).total_liquido,20);
  assert.equal(db.prepare("SELECT quantidade_estoque q FROM produtos WHERE id='SMOKE'").get().q,3);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM venda_edicoes').get().n,1);
  const mixed=await win.webContents.executeJavaScript(`(async()=>{
    await openCreditOrder(${sale.id});const modal=document.getElementById('creditOrderModal');
    if(document.getElementById('creditOrderSave').disabled||modal.querySelector('.modal-box').inert)throw Error('Editor reaberto ainda bloqueado pela atualização anterior');
    modal.querySelector('[data-credit-next="payments"]').click();modal.querySelector('[data-credit-method="MULTIPLO"]').click();
    for(const [method,value] of [['CREDITO_LOJA','10'],['DINHEIRO','5'],['PIX','5']]){const input=modal.querySelector('[data-credit-payment-amount="'+method+'"]');input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));}
    modal.querySelector('[data-credit-review]').click();document.getElementById('creditOrderReason').value='Redistribuir pagamento';modal.querySelector('[data-credit-save]').click();
    const required=document.getElementById('creditOrderAlert').textContent.includes('Confirme');document.getElementById('creditOrderReceipt').checked=true;modal.querySelector('[data-credit-save]').click();
    for(let attempt=0;attempt<100;attempt++){if(window.__clientRefreshRelease){window.__clientRefreshRelease();window.__clientRefreshRelease=null;break;}await new Promise(resolve=>setTimeout(resolve,20));}
    for(let attempt=0;attempt<150;attempt++){if(modal.classList.contains('hidden'))return {required,saved:true};await new Promise(resolve=>setTimeout(resolve,20));}
    return {required,saved:false,error:document.getElementById('creditOrderAlert').textContent};
  })()`);
  assert.deepEqual(mixed,{required:true,saved:true});
  assert.equal(db.prepare("SELECT SUM(valor) total FROM parcelas_credito WHERE status='PENDENTE'").get().total,10);
  assert.equal(db.prepare('SELECT SUM(valor) total FROM venda_pagamentos').get().total,20);
  const dialogs=await win.webContents.executeJavaScript(`(async()=>{
    await openCreditOrder(${sale.id});document.querySelector('#creditOrderModal [data-credit-next="payments"]').click();document.querySelector('[data-credit-method="DINHEIRO"]').click();closeCreditOrder();
    const confirm=document.getElementById('confirmModal'),editor=document.getElementById('creditOrderModal');
    const open=!confirm.classList.contains('hidden')&&!confirm.inert&&editor.inert;
    confirm.querySelector('.btn-modal-cancel').click();const kept=confirm.classList.contains('hidden')&&!editor.classList.contains('hidden')&&!editor.inert;
    closeCreditOrder();document.getElementById('confirmModalOkBtn').click();const discarded=editor.classList.contains('hidden');
    showMessageModal('Aviso de teste');const messageOpen=!confirm.classList.contains('hidden');document.getElementById('confirmModalOkBtn').click();
    return {open,kept,discarded,messageOpen,closed:confirm.classList.contains('hidden')};
  })()`);
  assert.deepEqual(dialogs,{open:true,kept:true,discarded:true,messageOpen:true,closed:true});
  const ipc=await win.webContents.executeJavaScript(`(async()=>{
    const refund=await apiRequest('/api/vendas/${sale.id}/estorno',{method:'POST',body:{motivo:'Teste IPC',senhaAdminAtual:'admin123'}});
    const movement=await window.api.movimentarEstoque({produto_id:'SMOKE',tipo:'ENTRADA_MANUAL',quantidade:1,motivo:'Teste'},authToken);
    const invalid=await window.api.getUsuarios('inventado');
    const channels=[
      token=>window.api.getRelatorioEstoqueMovimentacoes({periodo:'todos'},token),
      token=>window.api.getDetalheMovimentacaoEstoque(1,token),
      token=>window.api.exportarCsvMovimentacoesEstoque({periodo:'todos'},token)
    ];
    const reports=[];
    for(const channel of channels)reports.push({admin:await channel(authToken)});
    const cashier=await window.api.login({username:'caixa1',senha:'caixa123'});
    const products=await window.api.getProdutos({},cashier.dados.token);
    const deniedEdit=await window.api.prepararEdicaoPedido(${sale.id},cashier.dados.token);
    for(let i=0;i<channels.length;i++)Object.assign(reports[i],{cashier:await channels[i](cashier.dados.token),invalid:await channels[i]('inventado')});
    const admin=await window.api.login({username:'admin',senha:'admin123'});authToken=admin.dados.token;currentUser=admin.dados.usuario;
    return {refund,movement,invalid,products,deniedEdit,reports};
  })()`);
  assert.equal(ipc.movement.sucesso,true,JSON.stringify(ipc));
  assert.equal(ipc.movement.movimentacao.quantidade_nova,6);
  assert.equal(ipc.invalid.sucesso,false);
  assert.equal(ipc.deniedEdit.sucesso,false);
  assert.equal(ipc.products.produtos[0].preco_custo,undefined);
  for(const report of ipc.reports){
    assert.equal(report.admin.sucesso,true,JSON.stringify(report));
    assert.equal(report.cashier.sucesso,false);
    assert.equal(report.invalid.sucesso,false);
    assert.equal(report.cashier.dados,undefined);assert.equal(report.cashier.csv,undefined);
  }
  assert.equal(db.prepare('SELECT status FROM vendas').get().status,'ESTORNADA');
  assert.equal(db.prepare('SELECT status FROM parcelas_credito').get().status,'CANCELADA');
  const discounted=new SaleService(db).createSale({usuario_id:1,cliente_id:sale.cliente_id,itens:[{produto_id:'SMOKE',quantidade:3,desconto:1}],forma_pagamento:'CREDITO_LOJA'});
  const editor=new CreditOrderService(db);
  editor.updateOrder({venda_id:discounted.id,usuario_id:1,versao:editor.prepareOrder(discounted.id).versao,motivo:'Reduzir quantidade',itens:[{produto_id:'SMOKE',quantidade:1}],pagamentos:[{forma_pagamento:'CREDITO_LOJA',valor:9.67}],primeiro_vencimento:'2099-01-31'});
  const restored=await win.webContents.executeJavaScript(`(async()=>{
    await openCreditOrder(${discounted.id});const modal=document.getElementById('creditOrderModal');
    const input=modal.querySelector('[data-credit-quantity="SMOKE"]');input.value='3';input.dispatchEvent(new Event('input',{bubbles:true}));
    const displayed=Number(document.getElementById('creditOrderTotal').textContent.replace(/[^0-9]/g,''));
    modal.querySelector('[data-credit-next="payments"]').click();modal.querySelector('[data-credit-complete]').click();modal.querySelector('[data-credit-review]').click();
    document.getElementById('creditOrderReason').value='Restaurar quantidade';modal.querySelector('[data-credit-save]').click();
    for(let attempt=0;attempt<150;attempt++){if(modal.classList.contains('hidden'))return {displayed,saved:true};await new Promise(resolve=>setTimeout(resolve,20));}
    return {displayed,saved:false,error:document.getElementById('creditOrderAlert').textContent};
  })()`);
  assert.deepEqual(restored,{displayed:2900,saved:true});
  assert.equal(editor.prepareOrder(discounted.id).total_liquido,29);
  new SystemManagerService(db).saveBackupRoutineConfig({backup_ao_fechar:1});
  const runBackup=BackupService.prototype.runAutoBackup;
  try {
    BackupService.prototype.runAutoBackup=async()=>{throw new Error('Falha simulada do backup');};
    await win.webContents.executeJavaScript(`window.__closeReturned=false;window.__closeUnsubscribe=window.api.onAppClosingStatus(message=>{if(message.includes('continua aberto'))window.__closeReturned=true;});true;`);
    win.close();
    const failedClose=await win.webContents.executeJavaScript(`(async()=>{
      for(let attempt=0;attempt<200;attempt++){const modal=document.getElementById('confirmModal');if(!modal.classList.contains('hidden')&&document.getElementById('confirmModalMsg').textContent.includes('Falha simulada do backup')){modal.querySelector('.btn-modal-cancel').click();break;}await new Promise(resolve=>setTimeout(resolve,20));}
      for(let attempt=0;attempt<200;attempt++){if(window.__closeReturned){window.__closeUnsubscribe();return true;}await new Promise(resolve=>setTimeout(resolve,20));}return false;
    })()`);
    assert.equal(failedClose,true);assert.equal(win.isDestroyed(),false);
  } finally {BackupService.prototype.runAutoBackup=runBackup;}
  console.log('APP_SMOKE_OK');
}
