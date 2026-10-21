// Registra parâmetros operacionais selecionados; nunca copia formulários ou credenciais.
export function diagnosticContext(args, channel='') {
  const out={};
  const allowed=/^(id|.*_id|vendaId|clienteId|parcelaId|targetUserId|produtoId|tipo|status|quantidade|forma_pagamento|data_inicio|data_fim|page|limit|offset|parcelas|acrescimo_cartao|acrescimo_loja|total_desconto)$/;
  if(/:(get-by-id|delete|deactivate|preparar-edicao|estoque-movimentacao-detalhe)$/.test(channel)&&['number','string'].includes(typeof args[0]))out.id=String(args[0]).slice(0,80);
  for(const arg of args){
    if(!arg||typeof arg!=='object'||Array.isArray(arg))continue;
    for(const [key,value] of Object.entries(arg)){
      if(allowed.test(key)&&['number','string','boolean'].includes(typeof value))out[key]=typeof value==='string'?value.slice(0,80):value;
    }
    if(Array.isArray(arg.itens))out.itensQuantidade=arg.itens.length;
    if(Array.isArray(arg.pagamentos))out.meiosPagamento=arg.pagamentos.slice(0,8).map(p=>({forma_pagamento:p?.forma_pagamento,parcelas:p?.parcelas,valor:typeof p?.valor==='number'?p.valor:undefined}));
  }
  return out;
}
