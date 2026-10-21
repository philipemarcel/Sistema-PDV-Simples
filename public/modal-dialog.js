(() => {
  const modal=document.getElementById('confirmModal'),title=document.getElementById('confirmModalTitle'),message=document.getElementById('confirmModalMsg'),icon=document.getElementById('confirmModalIcon'),ok=document.getElementById('confirmModalOkBtn'),cancel=modal.querySelector('.btn-modal-cancel');
  let active=null;const queue=[];
  modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-labelledby',title.id);modal.setAttribute('aria-describedby',message.id);message.style.whiteSpace='pre-wrap';
  function open(options) {
    if(active){queue.push(options);return;}
    active={...options,opener:document.activeElement,background:[...document.body.children].filter(node=>node!==modal&&!['SCRIPT','STYLE','LINK'].includes(node.tagName)).map(node=>({node,inert:node.inert})),previousInert:modal.inert};
    active.background.forEach(({node})=>{node.inert=true;});modal.inert=false;
    title.textContent=options.messageOnly?'Aviso':'Confirmar ação';message.textContent=String(options.msg);icon.innerHTML=options.icon||AppIcons.alert;
    ok.textContent=options.okLabel;ok.className=options.okClass;cancel.textContent=options.cancelLabel||'Cancelar';cancel.classList.toggle('hidden',options.messageOnly);modal.classList.remove('hidden');
    (options.messageOnly?ok:cancel).focus();
  }
  function close(confirmed) {
    if(!active)return;const previous=active;active=null;modal.classList.add('hidden');modal.inert=previous.previousInert;previous.background.forEach(({node,inert})=>{node.inert=inert;});
    if(previous.opener?.isConnected)previous.opener.focus();
    if(confirmed&&typeof previous.onConfirm==='function'){try{Promise.resolve(previous.onConfirm()).catch(error=>window.showMessageModal(error.message));}catch(error){window.showMessageModal(error.message);}}
    if(!confirmed&&typeof previous.onCancel==='function')previous.onCancel();
    if(queue.length)open(queue.shift());
  }
  ok.onclick=()=>close(true);cancel.onclick=()=>close(false);
  modal.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close(false);return;}
    if(event.key==='Tab'){const first=active?.messageOnly?ok:cancel,last=ok;if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}
  });
  window.AppModalDialogs={confirm:(msg,icon,onConfirm,okLabel='Confirmar',okClass='btn-modal-confirm',onCancel=null,cancelLabel='Cancelar')=>open({msg,icon,onConfirm,okLabel,okClass,onCancel,cancelLabel,messageOnly:false})};
  window.showMessageModal=msg=>{if(msg)open({msg,icon:AppIcons.alert,okLabel:'Entendi',okClass:'btn-modal-confirm',messageOnly:true});};
  window.alert=window.showMessageModal;
  window.api.onClosingBackupError?.(error=>window.AppModalDialogs.confirm('Não foi possível concluir o backup de fechamento.\n\n'+error,AppIcons.alert,()=>window.api.resolveClosingBackup(true),'Fechar sem backup','btn-modal-confirm',()=>window.api.resolveClosingBackup(false),'Voltar ao aplicativo'));
})();
