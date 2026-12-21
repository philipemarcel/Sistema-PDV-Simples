const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // Autenticação
  login: (dados) => ipcRenderer.invoke('auth:login', dados),
  logout: () => ipcRenderer.invoke('auth:logout'),
  getMe: (token) => ipcRenderer.invoke('auth:me', token),

  // Gestão de Usuários (Admin)
  getUsuarios: (token) => ipcRenderer.invoke('admin:usuarios:list', token),
  createUsuario: (dados, token) => ipcRenderer.invoke('admin:usuarios:create', dados, token),
  updateSenhaUsuario: (dados, token) => ipcRenderer.invoke('admin:usuarios:update-senha', dados, token),

  // Categorias
  getCategorias: (token) => ipcRenderer.invoke('categorias:list', token),
  createCategoria: (dados, token) => ipcRenderer.invoke('categorias:create', dados, token),
  updateCategoria: (dados, token) => ipcRenderer.invoke('categorias:update', dados, token),
  deleteCategoria: (id, token) => ipcRenderer.invoke('categorias:delete', id, token),

  // Produtos & Estoque
  getProdutos: (params, token) => ipcRenderer.invoke('produtos:list', params, token),
  getProdutoById: (id, token) => ipcRenderer.invoke('produtos:get-by-id', id, token),
  createProduto: (dados, token) => ipcRenderer.invoke('produtos:create', dados, token),
  updateProduto: (dados, token) => ipcRenderer.invoke('produtos:update', dados, token),
  deleteProduto: (id, token) => ipcRenderer.invoke('produtos:delete', id, token),
  movimentarEstoque: (dados, token) => ipcRenderer.invoke('produtos:movimentar-estoque', dados, token),
  getMetricasEstoque: (token) => ipcRenderer.invoke('produtos:metricas-estoque', token),
  getVisaoGeralEstoque: (token) => ipcRenderer.invoke('produtos:visao-geral-estoque', token),

  // Imagens
  uploadImagem: (dados, token) => ipcRenderer.invoke('produtos:upload-imagem', dados, token),

  // Frente de Caixa & Vendas
  processarVenda: (dados, token) => ipcRenderer.invoke('pdv:processar-venda', dados, token),
  getVendaById: (id, token) => ipcRenderer.invoke('vendas:get-by-id', id, token),
  prepararEdicaoPedido: (id, token) => ipcRenderer.invoke('vendas:preparar-edicao', id, token),
  editarPedido: (dados, token) => ipcRenderer.invoke('vendas:editar-pedido', dados, token),
  prepararEstornoVenda: (id, token) => ipcRenderer.invoke('vendas:preparar-estorno', id, token),
  estornarVenda: (dados, token) => ipcRenderer.invoke('vendas:estornar', dados, token),
  confirmarRestituicaoEstorno: (dados, token) => ipcRenderer.invoke('vendas:confirmar-restituicao', dados, token),

  // Promoções
  getPromocoes: (token) => ipcRenderer.invoke('promocoes:list', token),
  getPromocaoById: (id, token) => ipcRenderer.invoke('promocoes:get', id, token),
  createPromocao: (dados, token) => ipcRenderer.invoke('promocoes:create', dados, token),
  updatePromocao: (dados, token) => ipcRenderer.invoke('promocoes:update', dados, token),
  deletePromocao: (id, token) => ipcRenderer.invoke('promocoes:delete', id, token),

  // Relatórios & Dashboard
  getRelatorioVendas: (params, token) => ipcRenderer.invoke('relatorios:vendas', params, token),
  exportarCsvVendas: (params, token) => ipcRenderer.invoke('relatorios:exportar-csv', params, token),
  getRelatorioEstoqueMovimentacoes: (params, token) => ipcRenderer.invoke('relatorios:estoque-movimentacoes', params, token),
  getDetalheMovimentacaoEstoque: (id, token) => ipcRenderer.invoke('relatorios:estoque-movimentacao-detalhe', id, token),
  exportarCsvMovimentacoesEstoque: (params, token) => ipcRenderer.invoke('relatorios:estoque-exportar-csv', params, token),


  // Diálogo nativo para seleção de arquivo de imagem
  selecionarImagem: () => ipcRenderer.invoke('dialog:selecionar-imagem'),

  // Backup e Restauração de Dados
  gerarBackup: (token) => ipcRenderer.invoke('backup:gerar', token),
  restaurarBackup: (token) => ipcRenderer.invoke('backup:restaurar', token),
  getAutoBackupStatus: (token) => ipcRenderer.invoke('backup:auto:status', token),
  listAutoBackups: (token) => ipcRenderer.invoke('backup:auto:listar', token),
  executarAutoBackupAgora: (token) => ipcRenderer.invoke('backup:auto:executar-agora', token),
  selecionarPastaAutoBackup: (token) => ipcRenderer.invoke('backup:auto:selecionar-pasta', token),
  resetPastaAutoBackup: (token) => ipcRenderer.invoke('backup:auto:reset-pasta', token),
  abrirPastaAutoBackup: (token) => ipcRenderer.invoke('backup:auto:abrir-pasta', token),
  restaurarAutoBackup: (caminhoArquivo, token) => ipcRenderer.invoke('backup:auto:restaurar', caminhoArquivo, token),
  onAutoBackupCompleted: (callback) => {
    const handler = (event, data) => callback(data);
    ipcRenderer.on('backup:auto-completed', handler);
    return () => ipcRenderer.removeListener('backup:auto-completed', handler);
  },
  onAppClosingStatus: (callback) => {
    const handler = (event, msg) => callback(msg);
    ipcRenderer.on('app:closing-status', handler);
    return () => ipcRenderer.removeListener('app:closing-status', handler);
  },
  onClosingBackupError: (callback) => {
    const handler = (event, message) => callback(message);
    ipcRenderer.on('app:closing-backup-error', handler);
    return () => ipcRenderer.removeListener('app:closing-backup-error', handler);
  },
  resolveClosingBackup: (shouldClose) => ipcRenderer.invoke('app:closing-backup-decision', shouldClose),

  // Gestão de Usuários - Inativação e Exclusão
  deactivateUsuario: (dados, token) => ipcRenderer.invoke('admin:usuarios:deactivate', dados, token),
  deleteUsuario: (dados, token) => ipcRenderer.invoke('admin:usuarios:delete', dados, token),

  // Clientes & Crediário
  getClientes: (params, token) => ipcRenderer.invoke('clientes:list', params, token),
  searchClientes: (busca, token) => ipcRenderer.invoke('clientes:search', busca, token),
  getClienteById: (id, token) => ipcRenderer.invoke('clientes:get-by-id', id, token),
  createCliente: (dados, token) => ipcRenderer.invoke('clientes:create', dados, token),
  updateCliente: (dados, token) => ipcRenderer.invoke('clientes:update', dados, token),
  deactivateCliente: (id, token) => ipcRenderer.invoke('clientes:deactivate', id, token),
  getHistoricoCliente: (dados, token) => ipcRenderer.invoke('clientes:historico', dados, token),
  getParcelasCliente: (dados, token) => ipcRenderer.invoke('clientes:parcelas', dados, token),
  getRecebimentosCrediarioCliente: (dados, token) => ipcRenderer.invoke('clientes:crediario-pagamentos', dados, token),
  pagarParcela: (dados, token) => ipcRenderer.invoke('parcelas:pagar', dados, token),
  pagarParcelasLote: (dados, token) => ipcRenderer.invoke('parcelas:pagar-lote', dados, token),
  receberValorAvulsoCrediario: (dados, token) => ipcRenderer.invoke('crediario:receber-avulso', dados, token),
  atualizarParcelasVencidas: (token) => ipcRenderer.invoke('parcelas:atualizar-vencidas', token),
  getLembretesVencimento: (params, token) => ipcRenderer.invoke('clientes:lembretes-vencimento', params, token),

  // Controles de Janela Borderless
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  maximizeWindow: () => ipcRenderer.invoke('window:maximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),
  isWindowMaximized: () => ipcRenderer.invoke('window:is-maximized'),
  onWindowMaximizedChange: (callback) => {
    const handler = (event, isMax) => callback(isMax);
    ipcRenderer.on('window:maximized-change', handler);
    return () => ipcRenderer.removeListener('window:maximized-change', handler);
  },

  // Personalização Visual e Temas
  getCustomizationConfig: () => ipcRenderer.invoke('customizacao:get-config'),
  saveCustomizationConfig: (config, token) => ipcRenderer.invoke('customizacao:save-config', config, token),
  resetCustomizationDefault: (token) => ipcRenderer.invoke('customizacao:reset-default', token),
  uploadLogoCustomizacao: (dados, token) => ipcRenderer.invoke('customizacao:upload-logo', dados, token),
  uploadLoginBgCustomizacao: (dados, token) => ipcRenderer.invoke('customizacao:upload-login-bg', dados, token),
  extrairCoresCustomizacao: (dados, token) => ipcRenderer.invoke('customizacao:extrair-cores', dados, token),
  onIconUpdated: (callback) => {
    if (typeof callback === 'function') {
      const handler = (event, data) => callback(data);
      ipcRenderer.on('customizacao:icon-updated', handler);
      return () => ipcRenderer.removeListener('customizacao:icon-updated', handler);
    }
  },

  // Gerenciador do Sistema (Nível Master • Infraestrutura & Licença)
  loginGerenciador: (dados) => ipcRenderer.invoke('gerenciador:login', dados),
  updateSenhaGerenciador: (dados, token) => ipcRenderer.invoke('gerenciador:update-senha', dados, token),
  getLicencaInfo: (token) => ipcRenderer.invoke('gerenciador:licenca:get', token),
  ativarLicenca: (dados, token) => ipcRenderer.invoke('gerenciador:licenca:ativar', dados, token),
  getBackupRotinaConfig: (token) => ipcRenderer.invoke('gerenciador:backup-rotina:get', token),
  saveBackupRotinaConfig: (dados, token) => ipcRenderer.invoke('gerenciador:backup-rotina:save', dados, token),
  getSystemLogs: (options, token) => ipcRenderer.invoke('gerenciador:logs:list', options, token),
  limparSystemLogs: (dias, token) => ipcRenderer.invoke('gerenciador:logs:limpar', dias, token),
  getSystemDiagnostics: (token) => ipcRenderer.invoke('gerenciador:diagnostico:get', token),
  registrarLog: (payload, token) => ipcRenderer.invoke('gerenciador:logs:registrar', payload, token),
  onOperationDiagnostic: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('diagnostic:recorded', handler);
    return () => ipcRenderer.removeListener('diagnostic:recorded', handler);
  },

  // Atualizações Incrementais (Patches)
  selecionarArquivoPatch: () => ipcRenderer.invoke('patch:selecionar-arquivo'),
  inspecionarPatch: (caminho) => ipcRenderer.invoke('patch:inspecionar', caminho),
  aplicarPatch: (caminho, token) => ipcRenderer.invoke('patch:aplicar', caminho, token),
  gerarPatch: (opcoes, token) => ipcRenderer.invoke('patch:gerar', opcoes, token),
  getPatchHistorico: (token) => ipcRenderer.invoke('patch:historico', token),
  reiniciarApp: () => ipcRenderer.invoke('app:reiniciar'),

  // Atualizações Online via GitHub Releases
  verificarAtualizacoesOnline: (opcoes) => ipcRenderer.invoke('update:check', opcoes),
  baixarAtualizacaoOnline: (asset) => ipcRenderer.invoke('update:download', asset),
  aplicarAtualizacaoOnline: (caminho, token) => ipcRenderer.invoke('update:apply', caminho, token),
  getConfigAtualizacaoOnline: () => ipcRenderer.invoke('update:get-config'),
  salvarConfigAtualizacaoOnline: (config, token) => ipcRenderer.invoke('update:save-config', config, token),
  onUpdateAvailable: (callback) => {
    const subscription = (event, info) => callback(info);
    ipcRenderer.on('update:available', subscription);
    return () => ipcRenderer.removeListener('update:available', subscription);
  },
  onUpdateDownloadProgress: (callback) => {
    const subscription = (event, progresso) => callback(progresso);
    ipcRenderer.on('update:download-progress', subscription);
    return () => ipcRenderer.removeListener('update:download-progress', subscription);
  }
});


