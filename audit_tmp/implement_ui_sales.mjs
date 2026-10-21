import fs from 'node:fs';
const file = 'public/index.html';
let html = fs.readFileSync(file,'utf8');
html = html.replace('    async function submitSale() {', `    let saleSubmitting = false;
    let checkoutRequestKey = null;
    async function submitSale() {
      if (saleSubmitting) return;
      saleSubmitting = true;
      const confirmButton = document.querySelector('#checkoutModal .btn-modal-confirm');
      if (confirmButton) confirmButton.disabled = true;
      try {`);
const endAnchor = '\n    function startNewSale() {';
const end = html.indexOf(endAnchor, html.indexOf('    async function submitSale()'));
const close = html.lastIndexOf('    }',end);
html = html.slice(0,close) + `      } finally {
        saleSubmitting = false;
        if (confirmButton) confirmButton.disabled = false;
      }
` + html.slice(close);
html = html.replace("      const isAPrazo = pagamentos.some(p => (p.parcelas && p.parcelas > 1));", "      const isAPrazo = selectedPayment === 'CREDITO_LOJA' || (selectedPayment === 'PIX' && pixModalidade === 'PRAZO') || pagamentos.some(p => p.forma_pagamento === 'CREDITO_LOJA' || (p.forma_pagamento === 'PIX' && p.parcelas > 1));");
const payloadStart = html.indexOf('      const payload = {',html.indexOf('async function submitSale()'));
html = html.slice(0,payloadStart) + html.slice(payloadStart).replace('      const payload = {', "      checkoutRequestKey ||= window.crypto.randomUUID();\n      const payload = {\n        idempotency_key: checkoutRequestKey,\n        a_prazo: selectedPayment === 'PIX' && pixModalidade === 'PRAZO',");
html = html.replace("        posCart = [];\n        renderPosCart();", "        posCart = [];\n        checkoutRequestKey = null;\n        renderPosCart();");
// A newly opened checkout is a new operation; retries within it reuse the key.
html = html.replace('    function openCheckoutModal() {', "    function openCheckoutModal() {\n      if (saleSubmitting) return;\n      checkoutRequestKey = null;");
fs.writeFileSync(file,html);
