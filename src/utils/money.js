export function toCents(value, label = 'Valor') {
  const number = Number(value);
  const cents = Math.round((number + Number.EPSILON) * 100);
  if (!Number.isFinite(number) || number < 0 || !Number.isSafeInteger(cents)) {
    throw new Error(`${label} deve ser um valor monetário válido e não negativo.`);
  }
  return cents;
}

export const fromCents = (cents) => cents / 100;

export function nonNegativeInteger(value, label = 'Quantidade') {
  const number = numericInput(value, label);
  if (!Number.isSafeInteger(number) || number < 0) {
    throw new Error(`${label} deve ser um número inteiro não negativo dentro do limite permitido.`);
  }
  return number;
}

export function numericInput(value, label = 'Valor') {
  if (!['string', 'number'].includes(typeof value) || (typeof value === 'string' && !value.trim()) || !Number.isFinite(Number(value))) {
    throw new Error(`${label} deve ser um número válido.`);
  }
  return Number(value);
}

// Divide a razão original apenas no final, sem acumular arredondamentos nas edições.
export function proportionalDiscount(baseCents, baseQuantity, quantity) {
  const base = BigInt(nonNegativeInteger(baseCents, 'Desconto'));
  const denominator = BigInt(positiveInteger(baseQuantity));
  const numerator = base * BigInt(positiveInteger(quantity));
  const result = Number((2n * numerator + denominator) / (2n * denominator));
  if (!Number.isSafeInteger(result)) throw new Error('Desconto excede o limite permitido.');
  return result;
}

export function validateCardFee(cardExtra, payments) {
  if (cardExtra > 0 && !payments.some(p => ['CARTAO_CREDITO', 'CARTAO_DEBITO'].includes(p.forma_pagamento))) {
    throw new Error('A taxa de cartão exige um pagamento com cartão.');
  }
}

export function positiveInteger(value, label = 'Quantidade') {
  const number = numericInput(value, label);
  if (!Number.isSafeInteger(number) || number < 1) {
    throw new Error(`${label} deve ser um número inteiro maior que zero.`);
  }
  return number;
}

export function splitCents(total, count) {
  const base = Math.floor(total / count);
  const remainder = total % count;
  if (base < 1) throw new Error('O valor não permite esse número de parcelas.');
  return Array.from({ length: count }, (_, index) => base + (index < remainder ? 1 : 0));
}

// Maiores restos, com desempate pela ordem de entrada. Preserva cada centavo.
export function allocateCents(total, weights) {
  nonNegativeInteger(total, 'Total do rateio');
  if (!weights.length) {
    if (total) throw new Error('Rateio sem destinatários.');
    return [];
  }
  let values = weights.map(weight => BigInt(nonNegativeInteger(weight, 'Peso do rateio')));
  let denominator = values.reduce((sum, value) => sum + value, 0n);
  if (!denominator) { values = values.map(() => 1n); denominator = BigInt(values.length); }
  const rows = values.map((weight, index) => {
    const numerator = BigInt(total) * weight;
    return {index, value: Number(numerator / denominator), remainder: numerator % denominator};
  });
  let remaining = total - rows.reduce((sum, row) => sum + row.value, 0);
  const ranked = [...rows].sort((a,b) => a.remainder === b.remainder ? a.index-b.index : a.remainder > b.remainder ? -1 : 1);
  for (let index=0; index<remaining; index++) ranked[index].value++;
  return rows.map(row => row.value);
}
