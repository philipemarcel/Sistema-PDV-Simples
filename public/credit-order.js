(() => {
  const modal = document.getElementById('creditOrderModal');
  const byId = id => document.getElementById('creditOrder' + id);
  const labels = {PIX:'PIX',DINHEIRO:'Dinheiro',CARTAO_DEBITO:'Cartão de débito',CARTAO_CREDITO:'Cartão de crédito',CREDITO_LOJA:'Crediário da loja'};
  const token = () => authToken || localStorage.getItem('pdv_token');
  const money = cents => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
  const cents = value => { const text=String(value).replace(',','.');if(!/^\d{1,8}(\.\d{0,2})?$/.test(text))return null;const [whole,decimal='']=text.split('.');return Number(whole)*100+Number(decimal.padEnd(2,'0')); };
  const localDate = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  const dueDate = (first,index) => {const [year,month,day]=first.split('-').map(Number);const date=new Date(year,month-1+index,1);date.setDate(Math.min(day,new Date(date.getFullYear(),date.getMonth()+1,0).getDate()));return date;};
  const deferred = payment => payment.forma_pagamento==='CREDITO_LOJA'||(payment.forma_pagamento==='PIX'&&(payment.parcelas>1||payment.a_prazo));
  const el = (tag,text,className) => {const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
  let state=null, opener=null, background=[], searchSequence=0, openSequence=0, searchTimer;
  const fail = message => {byId('Alert').textContent=message;byId('Alert').classList.toggle('hidden',!message);if(message&&!modal.classList.contains('hidden'))byId('Alert').scrollIntoView({block:'nearest'});};
  function subtotal(item) {
    const original=item.original;
    // Mesma razão e arredondamento inteiro de proportionalDiscount no serviço.
    const base=BigInt(original?.desconto_base_centavos??cents(original?.desconto_aplicado??0));
    const denominator=BigInt(original?.quantidade_base_desconto??original?.quantidade??item.quantidade);
    const discount=Number((2n*base*BigInt(item.quantidade)+denominator)/(2n*denominator));
    return cents(item.preco_unitario)*item.quantidade-discount;
  }
  function totals() {
    const base=state.items.reduce((total,item)=>total+subtotal(item),0),total=base+(cents(byId('CardFee').value)||0)+(cents(byId('StoreFee').value)||0);
    const received=cents(state.order.recebido),immediate=state.payments.filter(p=>!deferred(p)).reduce((n,p)=>n+(p.amount||0),0),credit=state.payments.filter(deferred).reduce((n,p)=>n+(p.amount||0),0);
    return {base,total,received,immediate,credit,remaining:total-received-immediate-credit};
  }
  function row(label,value,parent) {const line=el('div',undefined,'credit-order-row');line.append(el('span',label),el('strong',value,'credit-order-number'));parent.append(line);}
  function changed() {state.dirty=true;byId('Receipt').checked=false;fail('');renderTotals();}
  function renderTotals() {
    const t=totals();byId('Total').textContent=money(t.total);byId('Received').textContent=money(t.received);byId('Subtotal').textContent=money(t.base);byId('Extras').textContent=money(t.total-t.base);byId('Payable').textContent=money(t.total-t.received);
    const summary=byId('Summary');summary.replaceChildren();
    [['Total anterior',cents(state.order.total_liquido)],['Diferença',t.total-cents(state.order.total_liquido)],['Já recebido',t.received],['A receber agora',t.immediate],['Novo saldo a prazo',t.credit],['A distribuir',t.remaining]].forEach(([label,value])=>row(label,money(value),summary));
    byId('Balance').textContent=t.remaining===0?'Distribuição completa':t.remaining>0?'Falta distribuir '+money(t.remaining):'Excesso de '+money(-t.remaining);
    byId('Balance').dataset.invalid=String(t.remaining!==0);
    modal.querySelector('[data-credit-complete]').disabled=t.remaining===0;
    const schedule=byId('Schedule');schedule.replaceChildren();
    state.payments.filter(p=>deferred(p)&&p.amount>0&&Number.isInteger(p.parcelas)&&p.parcelas>0&&p.parcelas<=120).forEach(p=>{
      for(let index=0;index<p.parcelas;index++){
        const value=Math.floor(p.amount/p.parcelas)+(index<p.amount%p.parcelas?1:0);
        const date=byId('Due').value?dueDate(byId('Due').value,index).toLocaleDateString('pt-BR'):'Defina o vencimento';
        row(labels[p.forma_pagamento]+' · '+(index+1)+'/'+p.parcelas,date+' · '+money(value),schedule);
      }
    });
    byId('Due').closest('label').hidden=!t.credit;byId('Schedule').parentElement.hidden=!t.credit;
  }
  function renderItems() {
    const body=byId('Items');body.replaceChildren();
    state.items.forEach(item=>{
      const tr=el('tr'),name=el('td');name.append(el('strong',item.nome),el('p',money(cents(item.preco_unitario))+' por unidade','credit-order-muted'));
      const quantity=el('td'),input=el('input');input.type='number';input.min='1';input.max=String(item.estoque_disponivel);input.step='1';input.value=item.quantidade;input.className='form-input credit-order-number';input.setAttribute('aria-label','Quantidade de '+item.nome);input.dataset.creditQuantity=item.produto_id;
      const total=el('td',money(subtotal(item)),'credit-order-number');
      input.oninput=()=>{const count=Number(input.value);if(!Number.isSafeInteger(count)||count<1||count>item.estoque_disponivel){input.setCustomValidity('Informe uma quantidade entre 1 e '+item.estoque_disponivel+'.');changed();return;}input.setCustomValidity('');item.quantidade=count;total.textContent=money(subtotal(item));changed();};
      quantity.append(input);const action=el('td'),remove=el('button','Remover','btn-table-action');remove.type='button';remove.style.color='var(--danger-red)';remove.onclick=()=>{state.items=state.items.filter(p=>p!==item);renderItems();changed();};action.append(remove);tr.append(name,quantity,total,action);body.append(tr);
    });
  }
  function paymentField(label,input,iconName) {
    const node=el('div',undefined,'input-notched'),caption=el('label',label);caption.htmlFor=input.id;
    if(iconName){const icon=el('span');icon.innerHTML=AppIcons[iconName];caption.prepend(icon,document.createTextNode(' '));}
    node.append(caption,input);return node;
  }
  const paymentIcons={DINHEIRO:'cash',PIX:'pix',CARTAO_DEBITO:'card',CARTAO_CREDITO:'card',CREDITO_LOJA:'receipt',MULTIPLO:'multiplo'};
  function chooseMode(mode) {
    if(mode===state.mode)return;
    if(state.mode==='MULTIPLO')state.multipleDraft=state.payments.filter(p=>p.amount>0).map(p=>({...p}));
    if(mode==='MULTIPLO')state.payments=(state.multipleDraft||state.payments).map(p=>({...p}));
    else {const original=state.payments.find(p=>p.forma_pagamento===mode);state.payments=[{forma_pagamento:mode,amount:Math.max(0,totals().total-totals().received),parcelas:original?.parcelas||1,a_prazo:mode==='CREDITO_LOJA'||Boolean(original?.a_prazo)}];}
    state.mode=mode;renderPayments();changed();
  }
  function renderPicker() {
    const picker=byId('Picker');picker.replaceChildren();
    for(const method of ['DINHEIRO','PIX','CARTAO_DEBITO','CARTAO_CREDITO','MULTIPLO','CREDITO_LOJA']){
      const button=el('button',undefined,'payment-option-btn');button.type='button';button.dataset.creditMethod=method;button.classList.toggle('selected',state.mode===method);button.setAttribute('aria-pressed',String(state.mode===method));
      const icon=el('span');icon.innerHTML=AppIcons[paymentIcons[method]];button.append(icon,el('span',method==='MULTIPLO'?'Múltiplos':labels[method]));button.onclick=()=>chooseMode(method);picker.append(button);
    }
  }
  function renderPayments() {
    renderPicker();const body=byId('Payments');body.replaceChildren();
    if(state.mode==='MULTIPLO')Object.keys(labels).forEach(method=>{if(!state.payments.some(p=>p.forma_pagamento===method))state.payments.push({forma_pagamento:method,amount:0,parcelas:1,a_prazo:method==='CREDITO_LOJA'});});
    const order=['DINHEIRO','CARTAO_DEBITO','PIX','CARTAO_CREDITO','CREDITO_LOJA'];
    [...state.payments].sort((a,b)=>order.indexOf(a.forma_pagamento)-order.indexOf(b.forma_pagamento)).forEach((payment,index)=>{
      const section=el('div',undefined,'credit-payment-row'),fields=el('div',undefined,'credit-payment-pair'),amount=el('input'),count=el('select');
      const installments=['PIX','CARTAO_CREDITO','CREDITO_LOJA'].includes(payment.forma_pagamento);
      section.classList.toggle('credit-payment-wide',installments||state.mode!=='MULTIPLO');
      amount.id='creditPaymentAmount'+index;amount.type='number';amount.min='0';amount.step='0.01';amount.className='credit-order-number';amount.dataset.creditPaymentAmount=payment.forma_pagamento;amount.value=payment.amount==null?'':(payment.amount/100).toFixed(2);
      amount.oninput=()=>{payment.amount=amount.value===''?0:cents(amount.value);changed();};
      fields.append(paymentField(labels[payment.forma_pagamento]+' (R$)',amount,paymentIcons[payment.forma_pagamento]));
      if(installments){count.id='creditPaymentCount'+index;count.className='credit-order-number';[...new Set([...Array.from({length:12},(_,i)=>i+1),18,24,36,48,60,120,payment.parcelas])].sort((a,b)=>a-b).forEach(n=>count.add(new Option(n+'x',String(n))));count.value=payment.parcelas;count.onchange=()=>{payment.parcelas=Number(count.value);const pix=section.querySelector('[data-credit-pix]');if(pix){pix.disabled=payment.parcelas>1;pix.checked=payment.parcelas>1||Boolean(payment.a_prazo);}changed();};fields.append(paymentField('Parcelas',count));}
      else fields.classList.add('credit-payment-one');section.append(fields);
      if(payment.forma_pagamento==='PIX') {const label=el('label',undefined,'credit-order-confirm'),check=el('input');check.type='checkbox';check.dataset.creditPix='';check.checked=payment.parcelas>1||Boolean(payment.a_prazo);check.disabled=payment.parcelas>1;check.onchange=()=>{payment.a_prazo=check.checked;changed();};label.append(check,el('span','PIX a prazo'));section.append(label);}
      body.append(section);
    });
  }
  function validate() {
    if(!state.items.length)return 'Adicione pelo menos um produto ao pedido.';
    if([...byId('Items').querySelectorAll('input')].some(input=>!input.checkValidity()))return 'Revise as quantidades dos produtos.';
    if(cents(byId('CardFee').value)===null||cents(byId('StoreFee').value)===null)return 'Informe taxas válidas, com até duas casas decimais.';
    if(state.payments.some(p=>p.amount===null||p.amount<0||(p.amount>0&&(!Number.isSafeInteger(p.parcelas)||p.parcelas<1||p.parcelas>120||(deferred(p)&&p.parcelas>p.amount)))))return 'Revise os valores e o número de parcelas dos pagamentos.';
    const t=totals();if(t.total<t.received)return 'O total não pode ficar abaixo dos valores já recebidos.';
    if(t.remaining!==0)return 'Distribua exatamente o saldo do pedido antes de revisar.';
    if(t.credit&&(!byId('Due').value||!byId('Due').checkValidity()))return 'Escolha um vencimento válido a partir de hoje.';
    return '';
  }
  function step(name) {
    if(name==='review'){const error=validate();if(error){fail(error);return;}renderReview();}
    fail('');state.step=name;modal.dataset.step=name;modal.querySelectorAll('[data-credit-view]').forEach(view=>{view.hidden=view.dataset.creditView!==name;});modal.querySelectorAll('[data-credit-step]').forEach(button=>{if(button.dataset.creditStep===name)button.setAttribute('aria-current','step');else button.removeAttribute('aria-current');});
  }
  function renderReview() {
    const list=byId('Changes');list.replaceChildren();
    const original=new Map(state.order.itens.map(item=>[item.produto_id,item]));
    for(const id of new Set([...original.keys(),...state.items.map(i=>i.produto_id)])){
      const before=original.get(id),after=state.items.find(i=>i.produto_id===id);if((before?.quantidade||0)===(after?.quantidade||0))continue;
      list.append(el('li',(after?.nome||before.nome)+': '+(before?.quantidade||0)+' → '+(after?.quantidade||0)+' unidades.'));
    }
    const t=totals();list.append(el('li','Total: '+money(cents(state.order.total_liquido))+' → '+money(t.total)),el('li','Novo saldo a prazo: '+money(t.credit)));
    const payments=byId('ReviewPayments');payments.replaceChildren();state.payments.filter(p=>p.amount>0).forEach(p=>row(labels[p.forma_pagamento]+(deferred(p)?' a prazo':''),money(p.amount),payments));
    byId('ReceiptWrap').hidden=!t.immediate;
  }
  async function searchProducts() {
    const session=state,sequence=++searchSequence,query=byId('Search').value.trim();byId('Products').replaceChildren();if(!query||!session)return;
    try {
      const result=await window.api.getProdutos({busca:query,ativo:1,limit:20},token());if(state!==session||sequence!==searchSequence)return;if(!result.sucesso)throw Error(result.erro);
      const products=result.produtos||[];if(!products.length)byId('Products').append(el('p','Nenhum produto encontrado.','credit-order-muted'));
      products.forEach(product=>{const button=el('button',product.nome+' · '+money(cents(product.preco_venda)),'btn-action-secondary');button.type='button';button.dataset.creditProduct=product.id;button.onclick=()=>{
        const existing=state.items.find(i=>i.produto_id===product.id);
        if(existing){if(existing.quantidade>=existing.estoque_disponivel){fail('Estoque insuficiente para '+product.nome+'.');return;}existing.quantidade++;}
        else {if(product.quantidade_estoque<1){fail('Produto sem estoque disponível.');return;}const original=state.order.itens.find(i=>i.produto_id===product.id);state.items.push(original?{...original,original:{...original},quantidade:1}:{produto_id:product.id,nome:product.nome,preco_unitario:product.preco_venda,quantidade:1,estoque_disponivel:product.quantidade_estoque});}
        byId('Search').value='';byId('Products').replaceChildren();renderItems();changed();
      };byId('Products').append(button);});
    } catch(error){if(state===session)fail(error.message);}
  }
  window.openCreditOrder = async id => {
    if(state)return;
    const sequence=++openSequence;
    try {
      const result=await window.api.prepararEdicaoPedido(id,token());if(sequence!==openSequence)return;if(!result.sucesso)throw Error(result.erro);
      const order=result.pedido;opener=document.activeElement;
      state={order,items:order.itens.map(item=>({...item,original:{...item}})),payments:order.pagamentos_saldo.map(p=>({...p,amount:cents(p.valor)})),mode:order.pagamentos_saldo.length===1?order.pagamentos_saldo[0].forma_pagamento:'MULTIPLO',dirty:false,saving:false};
      byId('Title').textContent='Editar pedido #'+order.id;byId('Subtitle').textContent=order.cliente_nome+' · compra de '+parseSqliteDate(order.criado_em).toLocaleDateString('pt-BR');
      byId('CardFee').value=Number(order.acrescimo_cartao||0).toFixed(2);byId('StoreFee').value=Number(order.acrescimo_loja||0).toFixed(2);
      const today=localDate(new Date());byId('Due').min=today;byId('Due').value=order.primeiro_vencimento<today?today:order.primeiro_vencimento;
      byId('Reason').value='';byId('Receipt').checked=false;byId('Search').value='';byId('Products').replaceChildren();
      byId('History').replaceChildren();order.edicoes.forEach(edit=>byId('History').append(el('p',parseSqliteDate(edit.criado_em).toLocaleString('pt-BR')+' · '+edit.operador+' · '+edit.motivo)));if(!order.edicoes.length)byId('History').append(el('p','Nenhuma alteração anterior.'));
      modal.querySelectorAll('details').forEach(details=>{details.open=false;});renderItems();renderPayments();renderTotals();step('items');
      background=[...document.body.children].filter(node=>node!==modal&&!['SCRIPT','STYLE','LINK'].includes(node.tagName)).map(node=>({node,inert:node.inert}));background.forEach(({node})=>{node.inert=true;});
      modal.classList.remove('hidden');modal.querySelector('[data-credit-close]').focus();
    } catch(error){showToast('Erro ao abrir pedido: '+error.message,'error');}
  };
  function close(force=false) {
    if(state?.saving)return;
    if(!force&&state?.dirty){showConfirmModal('Descartar as alterações deste pedido?',AppIcons.alert,()=>close(true),'Descartar');return;}
    ++openSequence;++searchSequence;clearTimeout(searchTimer);modal.classList.add('hidden');background.forEach(({node,inert})=>{node.inert=inert;});background=[];state=null;if(opener?.isConnected)opener.focus();
  }
  window.closeCreditOrder=close;
  async function save() {
    if(!state||state.saving)return;const error=validate();if(error){fail(error);return;}
    if(!byId('Reason').value.trim()){fail('Informe o motivo da alteração.');byId('Reason').focus();return;}
    if(totals().immediate&&!byId('Receipt').checked){fail('Confirme o recebimento dos novos valores à vista.');return;}
    const session=state,payload={venda_id:session.order.id,versao:session.order.versao,motivo:byId('Reason').value.trim(),itens:session.items.map(i=>({produto_id:i.produto_id,quantidade:i.quantidade})),pagamentos:session.payments.filter(p=>p.amount>0).map(p=>({forma_pagamento:p.forma_pagamento,valor:p.amount/100,parcelas:p.parcelas,a_prazo:Boolean(p.a_prazo)})),acrescimo_cartao:cents(byId('CardFee').value)/100,acrescimo_loja:cents(byId('StoreFee').value)/100,primeiro_vencimento:byId('Due').value,confirmar_recebimento:byId('Receipt').checked};
    session.saving=true;byId('Save').disabled=true;byId('Save').textContent='Salvando…';modal.querySelector('.modal-box').inert=true;
    try {
      const result=await window.api.editarPedido(payload,token());if(!result.sucesso)throw Error(result.erro);
      session.saving=false;byId('Save').disabled=false;byId('Save').textContent='Salvar alterações';modal.querySelector('.modal-box').inert=false;close(true);
      await openClienteDetalhe(session.order.cliente_id);await loadParcelasCliente();await loadClientes(currentClientPage);
      showToast('Pedido atualizado com sucesso.','success');
    } catch(error){if(state===session)fail(error.message);}
    finally {session.saving=false;if(state===session){byId('Save').disabled=false;byId('Save').textContent='Salvar alterações';modal.querySelector('.modal-box').inert=false;}}
  }
  document.addEventListener('click',event=>{const button=event.target.closest('[data-credit-order]');if(button)window.openCreditOrder(Number(button.dataset.creditOrder));});
  modal.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button||!state||state.saving)return;
    if(button.hasAttribute('data-credit-close'))close();
    if(button.dataset.creditStep)step(button.dataset.creditStep);if(button.dataset.creditNext)step(button.dataset.creditNext);if(button.hasAttribute('data-credit-review'))step('review');
    if(button.hasAttribute('data-credit-complete')){const credit=state.payments.find(p=>p.forma_pagamento==='CREDITO_LOJA'),remaining=totals().remaining;if(credit){const value=(credit.amount||0)+remaining;if(value<=0){fail('Reduza os pagamentos à vista para redistribuir o saldo.');return;}credit.amount=value;}else if(remaining>0){state.payments.push({forma_pagamento:'CREDITO_LOJA',amount:remaining,parcelas:1,a_prazo:true});state.mode='MULTIPLO';}else{fail('Reduza os valores que excedem o saldo.');return;}renderPayments();changed();}
    if(button.hasAttribute('data-credit-save'))save();
  });
  byId('Search').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(searchProducts,200);};
  ['Due','CardFee','StoreFee'].forEach(id=>byId(id).addEventListener('input',()=>{if(state)changed();}));
  modal.addEventListener('keydown',event=>{
    if(state?.saving)return;
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();return;}
    if(event.key==='Tab'){const controls=[...modal.querySelectorAll('button,input,select,summary')].filter(node=>!node.disabled&&node.getClientRects().length),first=controls[0],last=controls.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}
  });
})();
