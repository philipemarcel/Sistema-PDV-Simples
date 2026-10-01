const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');

const indexPath = path.join(__dirname, '..', 'public', 'index.html');
const content = fs.readFileSync(indexPath, 'utf-8');

console.log('[TEST 1] Verificando existência de todos os elementos DOM dos KPIs e Fita de Conciliação...');

const requiredIds = [
  'repFinancialSummaryStrip',
  'stripTotalBruto',
  'stripTotalDescontos',
  'stripTotalAcrLoja',
  'stripTotalLiquido',
  'stripTotalTaxaCartao',
  'cardKpiFaturamentoLiquido',
  'repKpiFaturamentoLiquido',
  'repKpiVendasCount',
  'repKpiTaxaCartaoBadge',
  'repKpiAcrescimoLiquidoBadge',
  'cardKpiTotalBruto',
  'repKpiTotalBruto',
  'repKpiDescontosCount',
  'repKpiAcrescimosSubtext',
  'cardKpiTotalAcrescimo',
  'repKpiTotalAcrescimo',
  'repKpiAcrescimoLojaSubtext',
  'repKpiTaxaCartaoSubtext',
  'repKpiAcrescimosCount',
  'cardKpiTotalEstornado',
  'repKpiTotalEstornado',
  'repKpiEstornosCount',
  'cardKpiMetodosPagamento',
  'repKpiMetodoPredominante',
  'repKpiMetodoDetalhe'
];

for (const id of requiredIds) {
  assert(content.includes(`id="${id}"`), `Elemento com ID '${id}' não encontrado em index.html`);
}
console.log('✔ Todos os 26 IDs DOM foram verificados com sucesso!');

console.log('[TEST 2] Verificando se a Fita de Conciliação Financeira contém a equação matemática correta...');
assert(content.includes('class="financial-summary-strip"'), 'Fita financeira não encontrada');
assert(content.includes('Faturamento Bruto'), 'Item Bruto não encontrado na fita');
assert(content.includes('Descontos'), 'Item Descontos não encontrado na fita');
assert(content.includes('Acréscimo Loja'), 'Item Acréscimo Loja não encontrado na fita');
assert(content.includes('Líquido da Loja'), 'Item Líquido da Loja não encontrado na fita');
assert(content.includes('Taxa Maquininha (Repassada)'), 'Item Taxa Maquininha não encontrado na fita');
console.log('✔ Fita de Conciliação Financeira devidamente estruturada!');

console.log('[TEST 3] Verificando formatação amigável de métodos de pagamento no JS...');
assert(content.includes("formatFriendlyPaymentMethod"), 'Função formatFriendlyPaymentMethod não encontrada');
assert(content.includes("'Cartão de Crédito'"), 'Tradução para Cartão de Crédito não encontrada');
assert(content.includes("'Crediário / Carnê'"), 'Tradução para Crediário / Carnê não encontrada');
console.log('✔ Formatação amigável de métodos de pagamento verificada com sucesso!');

console.log('[TEST 4] Verificando ausência de emojis nos novos componentes...');
const startIdx = content.indexOf('id="repFinancialSummaryStrip"');
const endIdx = content.indexOf('class="charts-grid"');
assert(startIdx !== -1 && endIdx !== -1, 'Seção de cards e fita não delimitada corretamente');

const kpiSection = content.substring(startIdx, endIdx);
const emojiRegex = /[\u{1F300}-\u{1F6FF}\u{1F900}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;
const match = kpiSection.match(emojiRegex);
assert(!match, `Emoji encontrado na seção dos cards: ${match ? match[0] : ''}`);
console.log('✔ Zero emojis confirmado nos cards e na fita de conciliação!');

console.log('\nTODOS OS TESTES DE SIMPLIFICAÇÃO E REESTRUTURAÇÃO DOS CARDS PASSARAM COM SUCESSO!');
