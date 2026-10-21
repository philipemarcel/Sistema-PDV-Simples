import assert from 'node:assert/strict';
import { getDatabase } from '../src/config/database.js';
import { SystemManagerService } from '../src/services/systemManagerService.js';

export async function runTests(mainWindow) {
  console.log('[E2E TEST] Iniciando verificação ponta a ponta dos logs detalhados e modal de investigação...');

  const db = getDatabase();
  const service = new SystemManagerService(db);

  // 1. Injeta log de erro simulado com stack trace realista
  const fakeError = new TypeError("Cannot read properties of undefined (reading 'valor_total')");
  fakeError.code = 'ERR_CANNOT_READ_PROPERTIES';

  service.logEvent({
    nivel: 'CRITICO',
    modulo: 'PDV',
    acao: 'FALHA_PROCESSAR_VENDA',
    mensagem: 'Falha crítica ao calcular totais da venda no checkout',
    erro: fakeError,
    contexto: {
      carrinho: [{ id: 10, nome: 'Vestido Seda', qtd: 2 }],
      clienteId: 5,
      operador: 'caixa1',
      senha: 'tentativa_segredo'
    },
    usuarioId: 1
  });

  console.log('[E2E TEST] Log crítico gerado com sucesso. Verificando no banco...');

  // 2. Consulta logs via service
  const logsResult = service.getSystemLogs({ tipo: 'ERROS', limit: 5 });
  assert.ok(logsResult.logs.length > 0, 'Deve retornar logs de erro');
  
  const logCritico = logsResult.logs.find(l => l.nivel === 'CRITICO' && l.acao === 'FALHA_PROCESSAR_VENDA');
  assert.ok(logCritico, 'Log crítico deve ser encontrado');
  assert.equal(logCritico.hasError, true);
  assert.equal(logCritico.hasDetails, true);
  assert.ok(logCritico.detalhesObj.erro.stack.includes('valor_total'));
  assert.equal(logCritico.detalhesObj.contexto.senha, '[PROTEGIDO]');

  console.log('[E2E TEST] Verificando integração no Renderer via webContents...');

  // 3. Executa no contexto da página web
  const uiCheck = await mainWindow.webContents.executeJavaScript(`
    (async () => {
      // Força login do gerenciador para ter acesso
      const loginRes = await window.api.loginGerenciador({ username: 'gerenciador', senha: 'master2026' });
      if (!loginRes || !loginRes.sucesso) return { erro: 'Falha no login do gerenciador' };
      
      localStorage.setItem('pdv_token', loginRes.dados.token);

      // Carrega logs na interface
      await carregarGerenciadorLogs();

      // Checa tabela
      const tbody = document.getElementById('logsTableBody');
      const linhas = tbody ? tbody.querySelectorAll('tr').length : 0;
      
      // Busca o ID do log crítico
      const logCriticoCache = (window._gerenciadorLogsCache || []).find(l => l.acao === 'FALHA_PROCESSAR_VENDA');
      if (!logCriticoCache) return { erro: 'Log crítico não encontrado no cache do frontend', linhas };

      // Abre o modal de investigação forense
      abrirModalInvestigarLog(logCriticoCache.id);

      const modal = document.getElementById('modalDetalhesLog');
      const isModalVisible = modal && !modal.classList.contains('hidden');
      const badgeText = document.getElementById('logModalNivelBadge')?.textContent;
      const stackText = document.getElementById('logModalStackTrace')?.textContent;
      const errCodeText = document.getElementById('logModalErrorCode')?.textContent;
      const jsonContextText = document.getElementById('logModalContextJson')?.textContent;

      // Fecha o modal
      fecharModalInvestigarLog();
      const isModalClosed = modal && modal.classList.contains('hidden');

      return {
        sucesso: true,
        linhas,
        isModalVisible,
        isModalClosed,
        badgeText,
        hasStackTrace: Boolean(stackText && stackText.includes('valor_total')),
        errCodeText,
        hasContextJson: Boolean(jsonContextText && jsonContextText.includes('[PROTEGIDO]'))
      };
    })()
  `);

  console.log('[E2E TEST] Resultado da interface:', uiCheck);
  assert.equal(uiCheck.sucesso, true, 'Execução na interface deve retornar sucesso');
  assert.ok(uiCheck.linhas > 0, 'Tabela deve conter linhas de logs');
  assert.equal(uiCheck.isModalVisible, true, 'Modal de investigação deve ter ficado visível');
  assert.equal(uiCheck.isModalClosed, true, 'Modal de investigação deve fechar corretamente');
  assert.equal(uiCheck.badgeText, 'CRITICO', 'Badge deve exibir CRITICO');
  assert.equal(uiCheck.hasStackTrace, true, 'Terminal do modal deve renderizar stack trace');
  assert.equal(uiCheck.hasContextJson, true, 'Bloco de contexto deve conter dados sanitizados');

  console.log('✓ [E2E TEST] Todos os testes da interface e do motor forense de logs passaram com 100% de sucesso!');
}
