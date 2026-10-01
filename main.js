import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';

import { AuthService } from './src/services/authService.js';
import { CategoryService } from './src/services/categoryService.js';
import { ProductService } from './src/services/productService.js';
import { SaleService } from './src/services/saleService.js';
import { ReportService } from './src/services/reportService.js';
import { PromotionService } from './src/services/promotionService.js';
import { ImageService } from './src/services/imageService.js';
import { BackupService } from './src/services/backupService.js';
import { ClientService } from './src/services/clientService.js';
import { getDatabase, closeDatabase } from './src/config/database.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

const { app, BrowserWindow, ipcMain, protocol, net, dialog, shell } = require('electron');

// Caminho base para persistência (diretório da aplicação instalada ou raiz do projeto)
const baseDataDir = app.isPackaged ? path.dirname(process.execPath) : __dirname;
if (!process.env.DB_PATH) {
  process.env.DB_PATH = path.join(baseDataDir, 'pdv.db');
}
if (!process.env.UPLOAD_DIR) {
  process.env.UPLOAD_DIR = path.join(baseDataDir, 'uploads');
}

// Inicializa banco de dados SQLite
getDatabase();

// Instancia os serviços de negócio
const authService = new AuthService();
const categoryService = new CategoryService();
const productService = new ProductService();
const saleService = new SaleService();
const reportService = new ReportService();
const promotionService = new PromotionService();
const imageService = new ImageService(path.join(baseDataDir, 'uploads', 'produtos'));
const backupService = new BackupService();
const clientService = new ClientService();

// Configura privilégios para o protocolo local media://
protocol.registerSchemesAsPrivileged([
  { scheme: 'media', privileges: { standard: true, secure: true, supportFetchAPI: true, bypassCSP: true } }
]);

let mainWindow = null;

// Garante que apenas uma instância do aplicativo rode simultaneamente
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    // Registra protocolo media:// para carregar uploads e imagens locais com segurança
    protocol.handle('media', (request) => {
      try {
        let clean = request.url.replace(/^media:\/\/?/, '');
        if (clean.startsWith('app/')) {
          clean = clean.substring(4);
        }
        clean = decodeURIComponent(clean).replace(/^[/\\]+/, '');
        const filePath = path.join(baseDataDir, clean);
        if (!fs.existsSync(filePath)) {
          console.warn('[MEDIA PROTOCOL] Arquivo não encontrado:', filePath);
          return new Response('File not found', { status: 404 });
        }
        return net.fetch(pathToFileURL(filePath).toString());
      } catch (err) {
        console.error('Erro no protocolo media:', err);
        return new Response('File not found', { status: 404 });
      }
    });

    createWindow();
    startAutoBackupRoutine();
  });

  app.on('window-all-closed', () => {
    try {
      closeDatabase();
    } catch (e) {}
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
}

// ============================================================================
// ROTINAS DE BACKUP AUTOMÁTICO (A CADA 3 HORAS E AO FECHAR)
// ============================================================================
const AUTO_BACKUP_INTERVAL_MS = 3 * 60 * 60 * 1000; // 3 horas (10.800.000 ms)
let autoBackupTimer = null;

function startAutoBackupRoutine() {
  if (autoBackupTimer) clearInterval(autoBackupTimer);
  autoBackupTimer = setInterval(async () => {
    try {
      console.log('[AUTO-BACKUP 3H] Disparando rotina de backup automático de 3 horas...');
      const res = await backupService.runAutoBackup('3H');
      console.log('[AUTO-BACKUP 3H] Backup concluído com sucesso:', res.nomeArquivo, `(${res.tamanho} bytes)`);
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('backup:auto-completed', res);
      }
    } catch (err) {
      console.error('[AUTO-BACKUP 3H ERROR]', err.message);
    }
  }, AUTO_BACKUP_INTERVAL_MS);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 700,
    title: 'Dani Cristina Store • PDV & Gestão',
    icon: path.join(__dirname, 'public', 'favicon.ico'),
    autoHideMenuBar: true,
    frame: false,
    thickFrame: true,
    backgroundColor: '#2b1b28',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false
    }
  });

  // Carrega a interface via sistema de arquivos local
  mainWindow.loadFile(path.join(__dirname, 'public', 'index.html'));

  mainWindow.on('maximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:maximized-change', true);
    }
  });

  mainWindow.on('unmaximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:maximized-change', false);
    }
  });

  let isClosingWithBackup = false;

  mainWindow.on('close', async (e) => {
    if (isClosingWithBackup) {
      return; // Já executou o backup de fechamento, permite encerramento
    }
    e.preventDefault();
    isClosingWithBackup = true;

    try {
      console.log('[AUTO-BACKUP FECHAMENTO] Realizando cópia de segurança antes de encerrar...');
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('app:closing-status', 'Salvando cópia de segurança antes de fechar...');
      }
      // Timeout de segurança de 5 segundos para garantir que a janela fecha sem travar
      const backupPromise = backupService.runAutoBackup('FECHAMENTO');
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Timeout de 5s no backup de fechamento')), 5000)
      );
      await Promise.race([backupPromise, timeoutPromise]);
      console.log('[AUTO-BACKUP FECHAMENTO] Cópia de segurança de fechamento concluída com sucesso!');
    } catch (err) {
      console.error('[AUTO-BACKUP FECHAMENTO ERROR]', err.message);
    } finally {
      if (autoBackupTimer) clearInterval(autoBackupTimer);
      try {
        closeDatabase();
      } catch (e) {}
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.destroy();
      }
      app.quit();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ============================================================================
// HELPER: Validação de Token e Papel de Usuário
// ============================================================================
let currentSessionUser = null;

function getUserFromToken(token) {
  if (token) {
    try {
      const decoded = authService.verifyToken(token);
      currentSessionUser = {
        id: decoded.id,
        nome: decoded.nome,
        username: decoded.username,
        cargo: decoded.cargo
      };
      return currentSessionUser;
    } catch (err) {
      console.warn('[AUTH IPC] Token inválido ou expirado:', err.message);
    }
  }
  // Fallback: se houver sessão ativa iniciada pelo login no processo local Electron
  if (currentSessionUser) {
    return currentSessionUser;
  }
  return null;
}

function requireAuth(token) {
  const user = getUserFromToken(token);
  if (!user) {
    throw new Error('Não autorizado. Faça login novamente.');
  }
  return user;
}

function requireAdmin(token) {
  const user = requireAuth(token);
  if (user.cargo !== 'ADMIN') {
    throw new Error('Acesso negado. Ação restrita para administradores.');
  }
  return user;
}

// ============================================================================
// CANAIS IPC: AUTENTICAÇÃO E USUÁRIOS
// ============================================================================
ipcMain.handle('auth:login', async (event, { username, senha }) => {
  try {
    const result = authService.login(username, senha);
    currentSessionUser = result.usuario;
    return { sucesso: true, dados: result };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('auth:logout', async () => {
  currentSessionUser = null;
  return { sucesso: true };
});

ipcMain.handle('auth:me', async (event, token) => {
  try {
    const user = requireAuth(token);
    return { sucesso: true, usuario: user };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('admin:usuarios:list', async (event, token) => {
  try {
    requireAdmin(token);
    const db = getDatabase();
    const usuarios = db.prepare(`
      SELECT id, nome, username, cargo, ativo, criado_em, atualizado_em
      FROM usuarios
      ORDER BY id ASC
    `).all();
    return { sucesso: true, usuarios };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('admin:usuarios:create', async (event, { nome, username, senha, cargo }, token) => {
  try {
    const adminUser = requireAdmin(token);
    if (!nome || !username || !senha || !cargo) {
      throw new Error('Todos os campos (nome, username, senha, cargo) são obrigatórios.');
    }
    if (!['ADMIN', 'CAIXA'].includes(cargo)) {
      throw new Error('O cargo deve ser "ADMIN" ou "CAIXA".');
    }
    if (senha.length < 6) {
      throw new Error('A senha deve ter pelo menos 6 caracteres.');
    }

    const db = getDatabase();
    const bcrypt = require('bcryptjs');
    const senhaHash = bcrypt.hashSync(senha, 10);
    const stmt = db.prepare(`
      INSERT INTO usuarios (nome, username, senha_hash, cargo, ativo)
      VALUES (?, ?, ?, ?, 1)
    `);
    const info = stmt.run(nome.trim(), username.trim().toLowerCase(), senhaHash, cargo);
    authService.logAudit(adminUser.id, 'CRIACAO_USUARIO', `Criado usuário ID ${info.lastInsertRowid} (${username}) com papel ${cargo}`);

    return {
      sucesso: true,
      usuario: { id: info.lastInsertRowid, nome: nome.trim(), username: username.trim().toLowerCase(), cargo, ativo: 1 }
    };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('admin:usuarios:update-senha', async (event, { targetUserId, novaSenha, adminSenha, senhaAdminAtual }, token) => {
  try {
    const adminUser = requireAdmin(token);

    // Aceita o campo tanto como adminSenha quanto como senhaAdminAtual (compatibilidade com o frontend)
    const senhaAdmin = adminSenha || senhaAdminAtual;
    if (!senhaAdmin) {
      throw new Error('Confirmação da senha do administrador é obrigatória.');
    }
    if (!novaSenha || novaSenha.length < 6) {
      throw new Error('A nova senha deve ter no mínimo 6 caracteres.');
    }

    // Valida senha do admin
    const adminValid = authService.verifyAdminPassword(adminUser.id, senhaAdmin);
    if (!adminValid) {
      authService.logAudit(adminUser.id, 'SUDO_MODE_FALHA', 'Tentativa de alteração de senha de usuário com senha de admin inválida');
      throw new Error('Senha de administrador incorreta.');
    }

    const db = getDatabase();
    const user = db.prepare('SELECT id, username FROM usuarios WHERE id = ?').get(targetUserId);
    if (!user) throw new Error('Usuário não encontrado.');

    const bcrypt = require('bcryptjs');
    const novaSenhaHash = bcrypt.hashSync(novaSenha, 10);
    db.prepare(`
      UPDATE usuarios 
      SET senha_hash = ?, atualizado_em = CURRENT_TIMESTAMP 
      WHERE id = ?
    `).run(novaSenhaHash, targetUserId);

    authService.logAudit(adminUser.id, 'ALTERACAO_SENHA_USUARIO', `Alterada senha do usuário ID ${targetUserId} (${user.username})`);
    return { sucesso: true, mensagem: `Senha do usuário ${user.username} alterada com sucesso.` };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('admin:usuarios:deactivate', async (event, { targetUserId }, token) => {
  try {
    const adminUser = requireAdmin(token);
    const db = getDatabase();
    const user = db.prepare('SELECT id, username FROM usuarios WHERE id = ?').get(targetUserId);
    if (!user) throw new Error('Usuário não encontrado.');
    if (user.id === adminUser.id) throw new Error('Você não pode inativar seu próprio usuário.');
    db.prepare('UPDATE usuarios SET ativo = 0, atualizado_em = CURRENT_TIMESTAMP WHERE id = ?').run(targetUserId);
    authService.logAudit(adminUser.id, 'INATIVACAO_USUARIO', `Inativado usuário ID ${targetUserId} (${user.username})`);
    return { sucesso: true, mensagem: `Usuário @${user.username} inativado com sucesso.` };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('admin:usuarios:delete', async (event, { targetUserId }, token) => {
  try {
    const adminUser = requireAdmin(token);
    const db = getDatabase();
    const user = db.prepare('SELECT id, username, nome, cargo FROM usuarios WHERE id = ?').get(targetUserId);
    if (!user) throw new Error('Usuário não encontrado.');
    if (user.id === adminUser.id) throw new Error('Você não pode excluir seu próprio usuário.');

    if (user.cargo === 'ADMIN') {
      const totalAdmins = db.prepare("SELECT COUNT(*) as total FROM usuarios WHERE cargo = 'ADMIN'").get().total;
      if (totalAdmins <= 1) {
        throw new Error('Não é possível excluir o único administrador do sistema.');
      }
    }

    db.transaction(() => {
      // 1. Snapshot do nome do operador nas vendas históricas antes de desvincular
      const operadorNomeFinal = user.nome || user.username || 'Operador';
      db.prepare(`
        UPDATE vendas 
        SET operador_nome = COALESCE(operador_nome, ?) 
        WHERE usuario_id = ?
      `).run(operadorNomeFinal, targetUserId);

      // 2. Desvincular usuario_id das tabelas relacionadas para permitir a exclusão física sem violação de FK
      db.prepare('UPDATE vendas SET usuario_id = NULL WHERE usuario_id = ?').run(targetUserId);
      db.prepare('UPDATE movimentacoes_estoque SET usuario_id = NULL WHERE usuario_id = ?').run(targetUserId);
      db.prepare('UPDATE devolucoes SET usuario_admin_id = NULL WHERE usuario_admin_id = ?').run(targetUserId);
      db.prepare('UPDATE parcelas_credito SET usuario_baixa_id = NULL WHERE usuario_baixa_id = ?').run(targetUserId);
      db.prepare('UPDATE auditoria_logs SET usuario_id = NULL WHERE usuario_id = ?').run(targetUserId);

      // 3. Excluir literalmente o usuário
      db.prepare('DELETE FROM usuarios WHERE id = ?').run(targetUserId);

      authService.logAudit(adminUser.id, 'EXCLUSAO_USUARIO', `Excluído definitivamente operador ID ${targetUserId} (@${user.username} - ${user.nome})`);
    })();

    return { sucesso: true, mensagem: `Operador @${user.username} excluído com sucesso.` };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

// ============================================================================
// CANAIS IPC: CATEGORIAS
// ============================================================================
ipcMain.handle('categorias:list', async (event, token) => {
  try {
    requireAuth(token);
    const categorias = categoryService.listCategories(false);
    return { sucesso: true, categorias };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('categorias:create', async (event, dados, token) => {
  try {
    requireAdmin(token);
    const cat = categoryService.createCategory(dados);
    return { sucesso: true, categoria: cat };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('categorias:update', async (event, { id, dados }, token) => {
  try {
    requireAdmin(token);
    const cat = categoryService.updateCategory(id, dados);
    return { sucesso: true, categoria: cat };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('categorias:delete', async (event, id, token) => {
  try {
    requireAdmin(token);
    categoryService.deleteCategory(id);
    return { sucesso: true };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

// ============================================================================
// CANAIS IPC: PRODUTOS & ESTOQUE
// ============================================================================
ipcMain.handle('produtos:list', async (event, params, token) => {
  try {
    const user = requireAuth(token);
    const result = productService.listProducts(params, user.cargo);
    return { sucesso: true, ...result };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('produtos:get-by-id', async (event, id, token) => {
  try {
    const user = requireAuth(token);
    const produto = productService.getProductById(id, user.cargo);
    return { sucesso: true, produto };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('produtos:create', async (event, dados, token) => {
  try {
    const user = requireAdmin(token);
    const produto = productService.createProduct({ ...dados, usuario_id: user.id }, user.cargo);
    return { sucesso: true, produto };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('produtos:update', async (event, { id, dados }, token) => {
  try {
    const user = requireAdmin(token);
    const produto = productService.updateProduct(id, dados, user.cargo);
    return { sucesso: true, produto };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('produtos:delete', async (event, id, token) => {
  try {
    requireAdmin(token);
    productService.deleteProduct(id);
    return { sucesso: true };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('produtos:movimentar-estoque', async (event, { produto_id, tipo, quantidade, motivo }, token) => {
  try {
    const user = requireAdmin(token);
    const result = productService.moveStock({ produto_id, tipo, quantidade, motivo, usuario_id: user.id });
    return { sucesso: true, ...result };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('produtos:metricas-estoque', async (event, token) => {
  try {
    const user = requireAdmin(token);
    const metricas = productService.getStockMetrics(user.cargo);
    return { sucesso: true, metricas };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

// ============================================================================
// CANAL IPC: UPLOAD E PROCESSAMENTO DE IMAGEM WEBP VIA SHARP
// ============================================================================
ipcMain.handle('produtos:upload-imagem', async (event, { base64Data, filename }, token) => {
  try {
    requireAdmin(token);
    if (!base64Data) {
      throw new Error('Nenhuma imagem enviada.');
    }

    const cleanBase64 = base64Data.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    const url = await imageService.processAndSave(buffer, filename || 'produto');
    return { sucesso: true, url };
  } catch (error) {
    console.error('[IMAGE_UPLOAD_ERROR]', error.message);
    return { sucesso: false, erro: error.message };
  }
});

// ============================================================================
// CANAIS IPC: FRENTE DE CAIXA (PDV), VENDAS & ESTORNO
// ============================================================================
ipcMain.handle('pdv:processar-venda', async (event, dados, token) => {
  try {
    const user = requireAuth(token);
    const venda = saleService.createSale({ ...dados, usuario_id: user.id });
    return { sucesso: true, dados: venda };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('vendas:get-by-id', async (event, id, token) => {
  try {
    requireAuth(token);
    const venda = saleService.getSaleById(id);
    return { sucesso: true, venda };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('vendas:estornar', async (event, { vendaId, adminSenha, justificativa }, token) => {
  try {
    const user = requireAdmin(token);
    const resultado = saleService.refundSale(vendaId, adminSenha, justificativa, user.id);
    return { sucesso: true, ...resultado };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

// ============================================================================
// CANAIS IPC: PROMOÇÕES DINÂMICAS
// ============================================================================
ipcMain.handle('promocoes:list', async (event, token) => {
  try {
    requireAuth(token);
    const promocoes = promotionService.listPromotions();
    return { sucesso: true, promocoes };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('promocoes:get', async (event, id, token) => {
  try {
    requireAuth(token);
    const promocao = promotionService.getPromotionById(id);
    return { sucesso: true, promocao };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('promocoes:create', async (event, dados, token) => {
  try {
    requireAdmin(token);
    const promo = promotionService.createPromotion(dados);
    return { sucesso: true, promocao: promo };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('promocoes:update', async (event, dados, token) => {
  try {
    requireAdmin(token);
    const promo = promotionService.updatePromotion(dados);
    return { sucesso: true, promocao: promo };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('promocoes:delete', async (event, id, token) => {
  try {
    requireAdmin(token);
    promotionService.deletePromotion(id);
    return { sucesso: true };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

// ============================================================================
// CANAIS IPC: CLIENTES & CREDIÁRIO
// ============================================================================
ipcMain.handle('clientes:list', async (event, params, token) => {
  try {
    requireAuth(token);
    const result = clientService.listClients(params);
    return { sucesso: true, ...result };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('clientes:search', async (event, busca, token) => {
  try {
    requireAuth(token);
    const clientes = clientService.searchClients(busca);
    return { sucesso: true, clientes };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('clientes:get-by-id', async (event, id, token) => {
  try {
    requireAuth(token);
    const cliente = clientService.getClientById(id);
    return { sucesso: true, cliente };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('clientes:create', async (event, dados, token) => {
  try {
    requireAuth(token);
    const cliente = clientService.createClient(dados);
    return { sucesso: true, cliente };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('clientes:update', async (event, { id, dados }, token) => {
  try {
    requireAuth(token);
    const cliente = clientService.updateClient(id, dados);
    return { sucesso: true, cliente };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('clientes:deactivate', async (event, id, token) => {
  try {
    requireAdmin(token);
    const resultado = clientService.deactivateClient(id);
    return { sucesso: true, ...resultado };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('clientes:historico', async (event, { id, params }, token) => {
  try {
    requireAuth(token);
    const historico = clientService.getClientHistory(id, params);
    return { sucesso: true, ...historico };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('clientes:parcelas', async (event, { id, status }, token) => {
  try {
    requireAuth(token);
    const parcelas = clientService.getClientParcelas(id, { status });
    return { sucesso: true, parcelas };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('clientes:lembretes-vencimento', async (event, params, token) => {
  try {
    requireAuth(token);
    const lembretes = clientService.getUpcomingDueParcelas(params);
    return { sucesso: true, lembretes };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('parcelas:pagar', async (event, { parcelaId }, token) => {
  try {
    const user = requireAuth(token);
    const resultado = clientService.payParcela(parcelaId, user.id);
    return { sucesso: true, ...resultado };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('parcelas:atualizar-vencidas', async (event, token) => {
  try {
    requireAuth(token);
    const resultado = clientService.updateOverdueParcelas();
    return { sucesso: true, ...resultado };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

// ============================================================================
// CANAIS IPC: RELATÓRIOS & DASHBOARD ANALÍTICO
// ============================================================================
ipcMain.handle('relatorios:vendas', async (event, params, token) => {
  try {
    const user = requireAuth(token);
    const dados = reportService.getSalesReport(params);
    if (user.cargo === 'CAIXA') {
      delete dados.detalhamento_custo_venda;
      delete dados.detalhamento_total_bruto;
      delete dados.detalhamento_metodos_pagamento;
      delete dados.vendas;
      delete dados.itens_mais_vendidos;
      if (dados.graficos && dados.graficos.timeline) {
        dados.graficos.timeline = dados.graficos.timeline.map(t => ({
          tempo_label: t.tempo_label,
          total_vendas: t.total_vendas,
          total_bruto: t.total_bruto
        }));
      }
      if (dados.metricas) {
        delete dados.metricas.total_liquido_real;
        delete dados.metricas.total_estornado;
        delete dados.metricas.total_desconto;
        delete dados.metricas.total_acrescimo;
        delete dados.metricas.total_acrescimo_cartao;
        delete dados.metricas.total_acrescimo_loja;
      }
    }
    return { sucesso: true, dados };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('relatorios:exportar-csv', async (event, params, token) => {
  try {
    requireAdmin(token);
    const csv = reportService.exportSalesReportCsv(params);
    return { sucesso: true, csv };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

// ============================================================================
// CANAL IPC: DIÁLOGO NATIVO DE ARQUIVO (SELEÇÃO DE IMAGEM)
// ============================================================================
ipcMain.handle('dialog:selecionar-imagem', async () => {
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Selecione a foto do produto',
      properties: ['openFile'],
      filters: [{ name: 'Imagens', extensions: ['jpg', 'jpeg', 'png', 'webp'] }]
    });

    if (result.canceled || result.filePaths.length === 0) {
      return { sucesso: false, cancelado: true };
    }

    const filePath = result.filePaths[0];
    const buffer = fs.readFileSync(filePath);
    const ext = path.extname(filePath).replace('.', '').toLowerCase();
    const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    const base64 = `data:${mime};base64,${buffer.toString('base64')}`;
    const filename = path.basename(filePath);

    return { sucesso: true, base64, filename };
  } catch (error) {
    return { sucesso: false, erro: error.message };
  }
});

// ============================================================================
// CANAIS IPC: BACKUP E RESTAURAÇÃO DE DADOS (ADMIN)
// ============================================================================
ipcMain.handle('backup:gerar', async (event, token) => {
  try {
    requireAdmin(token);

    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}`;
    const defaultFilename = `Backup_DaniCristinaPDV_${dateStr}.pdvbackup`;

    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Salvar Cópia de Segurança do PDV',
      defaultPath: path.join(app.getPath('documents'), defaultFilename),
      filters: [
        { name: 'Backup Dani Cristina PDV (*.pdvbackup)', extensions: ['pdvbackup'] },
        { name: 'Arquivo ZIP (*.zip)', extensions: ['zip'] },
        { name: 'Todos os Arquivos (*.*)', extensions: ['*'] }
      ]
    });

    if (result.canceled || !result.filePath) {
      return { sucesso: false, cancelado: true };
    }

    const backupResult = await backupService.generateBackup(result.filePath);
    return backupResult;
  } catch (error) {
    console.error('[BACKUP_GERAR_ERROR]', error);
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('backup:restaurar', async (event, token) => {
  try {
    requireAdmin(token);

    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Selecionar Arquivo de Backup para Restauração',
      properties: ['openFile'],
      filters: [
        { name: 'Backup Dani Cristina PDV (*.pdvbackup, *.zip)', extensions: ['pdvbackup', 'zip'] },
        { name: 'Todos os Arquivos (*.*)', extensions: ['*'] }
      ]
    });

    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return { sucesso: false, cancelado: true };
    }

    const backupFilePath = result.filePaths[0];
    const restoreResult = await backupService.restoreBackup(backupFilePath);
    return restoreResult;
  } catch (error) {
    console.error('[BACKUP_RESTAURAR_ERROR]', error);
    return { sucesso: false, erro: error.message };
  }
});

// ============================================================================
// CANAIS IPC: ROTINAS DE BACKUP AUTOMÁTICO E CONFIGURAÇÃO DE DIRETÓRIO (ADMIN)
// ============================================================================
ipcMain.handle('backup:auto:status', async (event, token) => {
  try {
    requireAdmin(token);
    const status = backupService.getAutoBackupStatus();
    return { sucesso: true, ...status };
  } catch (error) {
    console.error('[BACKUP_AUTO_STATUS_ERROR]', error);
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('backup:auto:listar', async (event, token) => {
  try {
    requireAdmin(token);
    const backups = backupService.listAutoBackups();
    return { sucesso: true, backups };
  } catch (error) {
    console.error('[BACKUP_AUTO_LISTAR_ERROR]', error);
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('backup:auto:executar-agora', async (event, token) => {
  try {
    requireAdmin(token);
    const res = await backupService.runAutoBackup('MANUAL');
    return { sucesso: true, backup: res };
  } catch (error) {
    console.error('[BACKUP_AUTO_EXECUTAR_ERROR]', error);
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('backup:auto:selecionar-pasta', async (event, token) => {
  try {
    requireAdmin(token);
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Selecionar Pasta de Destino dos Backups Automáticos',
      defaultPath: backupService.getAutoBackupDir(),
      properties: ['openDirectory', 'createDirectory']
    });

    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return { sucesso: false, cancelado: true };
    }

    const novaPasta = result.filePaths[0];
    const pastaAtualizada = backupService.setAutoBackupDir(novaPasta);
    return { sucesso: true, pastaDestino: pastaAtualizada };
  } catch (error) {
    console.error('[BACKUP_AUTO_SELECIONAR_PASTA_ERROR]', error);
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('backup:auto:reset-pasta', async (event, token) => {
  try {
    requireAdmin(token);
    const pastaPadrao = backupService.resetAutoBackupDir();
    return { sucesso: true, pastaDestino: pastaPadrao };
  } catch (error) {
    console.error('[BACKUP_AUTO_RESET_PASTA_ERROR]', error);
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('backup:auto:abrir-pasta', async (event, token) => {
  try {
    requireAdmin(token);
    const pasta = backupService.getAutoBackupDir();
    if (!fs.existsSync(pasta)) {
      fs.mkdirSync(pasta, { recursive: true });
    }
    const openErr = await shell.openPath(pasta);
    if (openErr) {
      throw new Error(openErr);
    }
    return { sucesso: true, pasta };
  } catch (error) {
    console.error('[BACKUP_AUTO_ABRIR_PASTA_ERROR]', error);
    return { sucesso: false, erro: error.message };
  }
});

ipcMain.handle('backup:auto:restaurar', async (event, caminhoArquivo, token) => {
  try {
    requireAdmin(token);
    if (!caminhoArquivo || !fs.existsSync(caminhoArquivo)) {
      throw new Error('Arquivo de backup selecionado não foi encontrado.');
    }
    const restoreResult = await backupService.restoreBackup(caminhoArquivo);
    return restoreResult;
  } catch (error) {
    console.error('[BACKUP_AUTO_RESTAURAR_ERROR]', error);
    return { sucesso: false, erro: error.message };
  }
});

// ============================================================================
// CONTROLES DE JANELA BORDERLESS (Minimizar, Maximizar, Fechar)
// ============================================================================
ipcMain.handle('window:minimize', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.minimize();
  }
});

ipcMain.handle('window:maximize', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    } else {
      mainWindow.maximize();
      return true;
    }
  }
  return false;
});

ipcMain.handle('window:close', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.close();
  }
});

ipcMain.handle('window:is-maximized', () => {
  return (mainWindow && !mainWindow.isDestroyed()) ? mainWindow.isMaximized() : false;
});



