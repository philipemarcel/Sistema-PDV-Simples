import {toCents, fromCents, allocateCents} from '../utils/money.js';

const percent = (part,total) => total > 0 ? Number((part/total*100).toFixed(1)) : 0;
const bySale = rows => {
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.venda_id)) groups.set(row.venda_id, []);
    groups.get(row.venda_id).push(row);
  }
  return groups;
};

export function itemBreakdown(items) {
  const products = new Map();
  for (const rows of bySale(items).values()) {
    const weights = rows.map(row => toCents(row.subtotal));
    const extras = allocateCents(toCents(rows[0].acrescimo_loja || 0), weights.some(Boolean) ? weights : rows.map(row => row.quantidade));
    rows.forEach((item,index) => {
      const row = products.get(item.produto_id) || {
        produto_id:item.produto_id,produto_nome:item.produto_nome,imagem_path:item.imagem_path,
        categoria_id:item.categoria_id,categoria_nome:item.categoria_nome,
        quantidade_vendida:0,itens_custo_estimado:0,cost:0,gross:0,revenue:0,extra:0
      };
      row.quantidade_vendida += item.quantidade;
      row.itens_custo_estimado += item.custo_historico_estimado || 0;
      row.cost += item.quantidade * toCents(item.preco_custo_unitario || 0);
      row.gross += item.quantidade * toCents(item.preco_unitario);
      row.revenue += toCents(item.subtotal) + extras[index];
      row.extra += extras[index];
      products.set(item.produto_id,row);
    });
  }
  return [...products.values()].map(({cost,gross,revenue,extra,...row}) => ({
    ...row,preco_custo:fromCents(Math.round(cost/row.quantidade_vendida)),
    preco_venda_medio:fromCents(Math.round(gross/row.quantidade_vendida)),
    custo_total_cmv:fromCents(cost),receita_total:fromCents(revenue),
    acrescimo_loja:fromCents(extra),lucro_bruto_real:fromCents(revenue-cost),
    margem_lucro_pct:percent(revenue-cost,revenue)
  })).sort((a,b)=>b.lucro_bruto_real-a.lucro_bruto_real || String(a.produto_id).localeCompare(String(b.produto_id)));
}

export function paymentBreakdown(sales,payments) {
  const groups=bySale(payments),methods=new Map(),installments=new Map();
  for (const sale of sales) {
    const total=toCents(sale.total_liquido);
    const rows=groups.get(sale.id) || (total ? [{forma_pagamento:sale.forma_pagamento==='MULTIPLO'?'SEM_DETALHAMENTO':sale.forma_pagamento,valor:sale.total_liquido,parcelas:sale.parcelas}] : []);
    if (!rows.length) continue;
    const amounts=rows.map(row=>toCents(row.valor));
    const cardWeights=rows.map((row,index)=>row.forma_pagamento.startsWith('CARTAO_')?amounts[index]:0);
    const fee=toCents(sale.acrescimo_cartao || 0),cardTotal=cardWeights.reduce((n,value)=>n+value,0);
    const fees=allocateCents(Math.min(fee,cardTotal),cardWeights);
    // Em históricos onde a taxa supera o cartão, o restante foi financiado pelos outros meios.
    const remainder=allocateCents(Math.max(0,fee-cardTotal),amounts.map((amount,index)=>amount-fees[index]));
    const net=amounts.map((amount,index)=>amount-fees[index]-remainder[index]);
    const extras=allocateCents(toCents(sale.acrescimo_loja || 0),net);
    const merchandise=net.map((value,index)=>value-extras[index]);
    const discounts=allocateCents(toCents(sale.total_desconto),merchandise);
    const seen=new Set(),creditGroups=new Map();
    rows.forEach((payment,index)=>{
      const method=payment.forma_pagamento;
      const row=methods.get(method) || {forma_pagamento:method,quantidade:0,total_bruto:0,total_desconto:0,total_acrescimo_cartao:0,total_acrescimo_loja:0,liquido_loja:0,valor_total:0};
      if (!seen.has(method)) {row.quantidade++;seen.add(method);}
      row.total_bruto += merchandise[index]+discounts[index];row.total_desconto += discounts[index];
      row.total_acrescimo_cartao += fees[index]+remainder[index];row.total_acrescimo_loja += extras[index];
      row.liquido_loja += net[index];row.valor_total += amounts[index];methods.set(method,row);
      if (method==='CARTAO_CREDITO') {
        const count=payment.parcelas || 1;
        creditGroups.set(count,(creditGroups.get(count)||0)+amounts[index]);
      }
    });
    for (const [count,value] of creditGroups) {
      const row=installments.get(count) || {parcelas:count,quantidade:0,valor_total:0};
      row.quantidade++;row.valor_total+=value;installments.set(count,row);
    }
  }
  const total=[...methods.values()].reduce((n,row)=>n+row.valor_total,0);
  const result=[...methods.values()].map(row=>({
    ...Object.fromEntries(Object.entries(row).map(([key,value])=>[key,key==='forma_pagamento'||key==='quantidade'?value:fromCents(value)])),
    total_acrescimo:fromCents(row.total_acrescimo_cartao+row.total_acrescimo_loja),
    percentual:percent(row.valor_total,total),ticket_medio:fromCents(Math.round(row.valor_total/row.quantidade))
  })).sort((a,b)=>b.valor_total-a.valor_total || a.forma_pagamento.localeCompare(b.forma_pagamento));
  return {metodos:result,parcelamento_credito:[...installments.values()].sort((a,b)=>a.parcelas-b.parcelas).map(row=>({...row,valor_total:fromCents(row.valor_total)}))};
}
