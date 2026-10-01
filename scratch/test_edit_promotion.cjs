const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');

async function runTests() {
  console.log('[TEST 1] Inicializando banco e serviços de teste...');
  const { getDatabase, closeDatabase } = await import('../src/config/database.js');
  const { PromotionService } = await import('../src/services/promotionService.js');
  const { CategoryService } = await import('../src/services/categoryService.js');
  const { ProductService } = await import('../src/services/productService.js');
  const { seedUsers } = await import('../src/db/seed.js');

  const testDbPath = path.join(__dirname, 'test_promo_edit.db');
  if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);

  const db = getDatabase(testDbPath);
  seedUsers(db);

  const catService = new CategoryService(db);
  const cat1 = catService.createCategory({ nome: 'Bebidas', descricao: 'Bebidas diversas' });
  const cat2 = catService.createCategory({ nome: 'Vestuário', descricao: 'Roupas' });

  const prodService = new ProductService(db);
  const prod1 = prodService.createProduct({
    id: 'REFRI-01',
    nome: 'Refrigerante Cola 2L',
    categoria_id: cat1.id,
    quantidade_estoque: 50,
    preco_custo: 5.00,
    preco_venda: 10.00,
    usuario_id: 1
  });

  const prod2 = prodService.createProduct({
    id: 'SUCO-02',
    nome: 'Suco de Laranja 1L',
    categoria_id: cat1.id,
    quantidade_estoque: 30,
    preco_custo: 4.00,
    preco_venda: 8.00,
    usuario_id: 1
  });

  const prod3 = prodService.createProduct({
    id: 'AGUA-03',
    nome: 'Água Mineral 500ml',
    categoria_id: cat1.id,
    quantidade_estoque: 100,
    preco_custo: 1.00,
    preco_venda: 3.00,
    usuario_id: 1
  });

  const promoService = new PromotionService(db);

  console.log('[TEST 2] Criando promoção inicial com múltiplos produtos...');
  const promoMulti = promoService.createPromotion({
    nome: 'Combo Bebidas 20% OFF',
    tipo_alvo: 'PRODUTO',
    alvo_id: 'REFRI-01,SUCO-02',
    tipo_desconto: 'PORCENTAGEM',
    valor_desconto: 20.00,
    data_inicio: null,
    data_fim: null
  });

  assert.strictEqual(promoMulti.nome, 'Combo Bebidas 20% OFF');
  assert.strictEqual(promoMulti.valor_desconto, 20);
  assert.strictEqual(promoMulti.ativo, 1);
  console.log('✔ Promoção com múltiplos produtos criada com sucesso!');

  console.log('[TEST 3] Testando getPromotionById com múltiplos produtos...');
  const promoBuscada = promoService.getPromotionById(promoMulti.id);
  assert.strictEqual(promoBuscada.id, promoMulti.id);
  assert.strictEqual(promoBuscada.nome, 'Combo Bebidas 20% OFF');
  assert(promoBuscada.alvo_nome.includes('Refrigerante Cola 2L'), 'alvo_nome deve conter Refrigerante Cola 2L');
  assert(promoBuscada.alvo_nome.includes('Suco de Laranja 1L'), 'alvo_nome deve conter Suco de Laranja 1L');
  console.log('✔ getPromotionById retornou dados e alvo_nome com os nomes dos produtos resolvidos:', promoBuscada.alvo_nome);

  console.log('[TEST 4] Testando cálculo de desconto em múltiplos produtos...');
  // prod1 (10.00) deve receber 20% = 2.00
  let descProd1 = promoService.calculateBestDiscount('REFRI-01', cat1.id, 10.00);
  assert.strictEqual(descProd1.desconto, 2.00);
  assert.strictEqual(descProd1.promocao, 'Combo Bebidas 20% OFF');

  // prod2 (8.00) deve receber 20% = 1.60
  let descProd2 = promoService.calculateBestDiscount('SUCO-02', cat1.id, 8.00);
  assert.strictEqual(descProd2.desconto, 1.60);
  assert.strictEqual(descProd2.promocao, 'Combo Bebidas 20% OFF');

  // prod3 (3.00) NÃO está no combo, deve receber 0.00
  let descProd3 = promoService.calculateBestDiscount('AGUA-03', cat1.id, 3.00);
  assert.strictEqual(descProd3.desconto, 0.00);
  assert.strictEqual(descProd3.promocao, null);
  console.log('✔ Descontos calculados com precisão cirúrgica para múltiplos alvos!');

  console.log('[TEST 5] Editando promoção para incluir AGUA-03 via Array e alterar desconto...');
  const promoAtualizada = promoService.updatePromotion({
    id: promoMulti.id,
    nome: 'Mega Combo Bebidas R$ 2,00 OFF',
    tipo_alvo: 'PRODUTO',
    alvo_id: ['REFRI-01', 'SUCO-02', 'AGUA-03'],
    tipo_desconto: 'VALOR_FIXO',
    valor_desconto: 2.00,
    data_inicio: null,
    data_fim: null,
    ativo: 1
  });

  assert.strictEqual(promoAtualizada.id, promoMulti.id);
  assert.strictEqual(promoAtualizada.nome, 'Mega Combo Bebidas R$ 2,00 OFF');
  assert.strictEqual(promoAtualizada.valor_desconto, 2.00);

  // Agora AGUA-03 também deve receber desconto
  descProd3 = promoService.calculateBestDiscount('AGUA-03', cat1.id, 3.00);
  assert.strictEqual(descProd3.desconto, 2.00);
  assert.strictEqual(descProd3.promocao, 'Mega Combo Bebidas R$ 2,00 OFF');
  console.log('✔ Promoção atualizada com novo array de produtos e novo desconto aplicado a todos!');

  console.log('[TEST 6] Editando promoção para Desconto em Categoria...');
  const promoCat = promoService.updatePromotion({
    id: promoMulti.id,
    nome: 'Desconto Fixo Bebidas',
    tipo_alvo: 'CATEGORIA',
    alvo_id: cat1.id,
    tipo_desconto: 'VALOR_FIXO',
    valor_desconto: 1.50,
    data_inicio: null,
    data_fim: null,
    ativo: 1
  });

  assert.strictEqual(promoCat.alvo_nome, 'Bebidas');
  descProd1 = promoService.calculateBestDiscount('REFRI-01', cat1.id, 10.00);
  assert.strictEqual(descProd1.desconto, 1.50);
  console.log('✔ Edição de alvo para CATEGORIA e desconto verificado!');

  console.log('[TEST 7] Inativando promoção (ativo = 0)...');
  promoService.updatePromotion({
    id: promoMulti.id,
    nome: 'Desconto Fixo Bebidas',
    tipo_alvo: 'CATEGORIA',
    alvo_id: cat1.id,
    tipo_desconto: 'VALOR_FIXO',
    valor_desconto: 1.50,
    ativo: 0
  });

  descProd1 = promoService.calculateBestDiscount('REFRI-01', cat1.id, 10.00);
  assert.strictEqual(descProd1.desconto, 0, 'Promoção inativa não deve conceder desconto!');
  assert.strictEqual(descProd1.promocao, null);
  console.log('✔ Promoção inativada com sucesso! Desconto zero verificado.');

  console.log('[TEST 8] Testando validações de erro ao atualizar...');
  assert.throws(() => {
    promoService.updatePromotion({
      id: 9999,
      nome: 'Teste',
      tipo_alvo: 'PRODUTO',
      alvo_id: 'REFRI-01',
      tipo_desconto: 'PORCENTAGEM',
      valor_desconto: 10
    });
  }, /Promoção não encontrada/);

  assert.throws(() => {
    promoService.updatePromotion({
      id: promoMulti.id,
      nome: '',
      tipo_alvo: 'PRODUTO',
      alvo_id: 'REFRI-01',
      tipo_desconto: 'PORCENTAGEM',
      valor_desconto: 10
    });
  }, /nome da promoção é obrigatório/);

  assert.throws(() => {
    promoService.updatePromotion({
      id: promoMulti.id,
      nome: 'Teste',
      tipo_alvo: 'PRODUTO',
      alvo_id: 'REFRI-01',
      tipo_desconto: 'PORCENTAGEM',
      valor_desconto: 150
    });
  }, /não pode exceder 100%/);
  console.log('✔ Todas as validações de erro passaram com sucesso!');

  console.log('[TEST 9] Verificando integração no arquivo public/index.html...');
  const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf-8');
  assert(indexHtml.includes('openEditPromotionModal'), 'openEditPromotionModal não encontrado em index.html');
  assert(indexHtml.includes('id="editPromoId"'), 'editPromoId não encontrado no formulário do modal');
  assert(indexHtml.includes('id="promoAtivoGroup"'), 'promoAtivoGroup não encontrado no formulário');
  assert(indexHtml.includes('formatForDateTimeLocal'), 'formatForDateTimeLocal não encontrado em index.html');
  assert(indexHtml.includes('renderSelectedPromotionProductsTable'), 'renderSelectedPromotionProductsTable ausente');
  assert(indexHtml.includes('searchProductsForPromotion'), 'searchProductsForPromotion ausente');
  assert(indexHtml.includes('id="promoProductSearch"'), 'promoProductSearch ausente');
  assert(indexHtml.includes('id="promoSearchResults"'), 'promoSearchResults ausente');
  assert(indexHtml.includes('id="promoSelectedProductsTableBody"'), 'promoSelectedProductsTableBody ausente');
  assert(!indexHtml.includes('id="promoProductsChecklist"'), 'promoProductsChecklist NÃO deve existir (não deve ter checklist fixa)');
  assert(indexHtml.includes('clearPromotionProductSelection'), 'clearPromotionProductSelection ausente');
  assert(indexHtml.includes('[IPC fallback]'), 'IPC fallback não implementado em index.html');

  // Verifica ausência de emojis nos elementos de promoção
  const promoSectionStart = indexHtml.indexOf('id="tabPromocoesSection"');
  const promoSectionEnd = indexHtml.indexOf('id="tabBackupSection"');
  const promoSection = indexHtml.substring(promoSectionStart, promoSectionEnd);
  const emojiRegex = /[\u{1F300}-\u{1F6FF}\u{1F900}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;
  const emojiMatch = promoSection.match(emojiRegex);
  assert(!emojiMatch, `Emoji encontrado na seção de promoções: ${emojiMatch ? emojiMatch[0] : ''}`);
  console.log('✔ index.html verificado: busca com autocomplete POS, tabela de apenas selecionados e zero emojis confirmados!');

  console.log('[TEST 10] Verificando preload.cjs e main.js...');
  const preloadCjs = fs.readFileSync(path.join(__dirname, '..', 'preload.cjs'), 'utf-8');
  assert(preloadCjs.includes('getPromocaoById:'), 'getPromocaoById ausente em preload.cjs');
  assert(preloadCjs.includes('updatePromocao:'), 'updatePromocao ausente em preload.cjs');

  const mainJs = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf-8');
  assert(mainJs.includes("'promocoes:get'"), 'IPC promocoes:get ausente em main.js');
  assert(mainJs.includes("'promocoes:update'"), 'IPC promocoes:update ausente em main.js');
  console.log('✔ preload.cjs e main.js verificados com sucesso!');

  console.log('\n========================================================================');
  console.log('TODOS OS TESTES DE EDIÇÃO E SELEÇÃO MÚLTIPLA DE PROMOÇÕES PASSARAM (100%)');
  console.log('========================================================================');
}

runTests().catch(err => {
  console.error('❌ Falha nos testes:', err);
  process.exit(1);
});
