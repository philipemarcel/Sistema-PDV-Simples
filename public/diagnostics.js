(() => {
  const recorded=new Map();
  window.api?.onOperationDiagnostic?.(({message})=>{
    if(recorded.size>=100)recorded.delete(recorded.keys().next().value);
    recorded.set(message,Date.now());
  });
  function context(){
    return {tela:document.querySelector('.nav-item-link.active')?.id||document.querySelector('[id^="tab"][id$="Section"]:not(.hidden)')?.id||'login',modal:[...document.querySelectorAll('[role="dialog"],.modal-overlay')].find(el=>!el.classList.contains('hidden')&&getComputedStyle(el).display!=='none')?.id||null};
  }
  function send(action,error,message){
    if(!window.api?.registrarLog)return;
    // A falha do registro não deve originar outra promessa rejeitada nem outro log.
    try{
      let token=null;try{token=typeof authToken!=='undefined'?authToken:localStorage.getItem('pdv_token');}catch{}
      Promise.resolve(window.api.registrarLog({acao:action,mensagem:message,erro:error,contexto:context()},token)).catch(()=>{});
    }catch{}
  }
  function errorDetails(error,seen=new WeakSet(),depth=0){
    if(!error||typeof error!=='object')return {message:String(error)};
    if(seen.has(error)||depth>5)return {message:'[Causa circular ou limite de profundidade]'};
    seen.add(error);
    return {name:error.name,message:error.message,stack:error.stack,code:error.code,cause:error.cause?errorDetails(error.cause,seen,depth+1):undefined};
  }
  window.addEventListener('error',event=>send('FRONTEND_WINDOW_ERROR',{...errorDetails(event.error),message:event.message,filename:event.filename,lineno:event.lineno,colno:event.colno},event.message));
  window.addEventListener('unhandledrejection',event=>send('FRONTEND_UNHANDLED_REJECTION',errorDetails(event.reason),event.reason?.message||String(event.reason)));
  const originalError=console.error.bind(console);
  console.error=(...args)=>{
    originalError(...args);
    const message=args.map(arg=>typeof arg==='string'?arg:arg?.message||'[objeto]').join(' ').slice(0,2000);
    for(const [known,time] of recorded){if(Date.now()-time>3000)recorded.delete(known);else if(known&&message.includes(known))return;}
    const error=args.find(arg=>arg instanceof Error);
    send('FRONTEND_CAUGHT_ERROR',error?errorDetails(error):null,message);
  };
})();
