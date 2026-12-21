import {AsyncLocalStorage} from 'node:async_hooks';
import {randomUUID} from 'node:crypto';
import {DiagnosticLogger, configureDiagnosticDirectory, classifyOperationError} from './src/services/diagnosticLogger.js';
import {diagnosticContext} from './src/utils/diagnosticContext.js';
import { BackupScheduler } from './src/services/backupScheduler.js';
import { SessionService } from './src/services/sessionService.js';
import { resolveMediaPath } from './src/utils/media.js';
import { createRequire } from 'module';
import path from 'path';
import fs from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';

import { AuthService } from './src/services/authService.js';
import { CategoryService } from './src/services/categoryService.js';
import { ProductService } from './src/services/productService.js';
import { SaleService } from './src/services/saleService.js';
import { CreditOrderService } from './src/services/creditOrderService.js';
import { ReportService } from './src/services/reportService.js';
import { PromotionService } from './src/services/promotionService.js';
import { ImageService } from './src/services/imageService.js';
import { BackupService } from './src/services/backupService.js';
import { ClientService } from './src/services/clientService.js';
import { CustomizationService } from './src/services/customizationService.js';
import { SystemManagerService } from './src/services/systemManagerService.js';
import { PatchService } from './src/services/patchService.js';
import { UpdateService } from './src/services/updateService.js';
import { getDatabase, closeDatabase } from './src/config/database.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

const { app, BrowserWindow, ipcMain, protocol, net, dialog, shell, nativeImage } = require('electron');

// Caminho base para persistência (diretório da aplicação instalada ou raiz do projeto)
const baseDataDir = app.isPackaged ? path.dirname(process.execPath) : __dirname;
if (!process.env.DB_PATH) {
  process.env.DB_PATH = path.join(baseDataDir, 'pdv.db');
}
if (!process.env.UPLOAD_DIR) {
  process.env.UPLOAD_DIR = path.join(baseDataDir, 'uploads');
}
process.env.DB_PATH = path.resolve(baseDataDir, process.env.DB_PATH);
process.env.UPLOAD_DIR = path.resolve(baseDataDir, process.env.UPLOAD_DIR);
if (process.env.AUTOMATED_TEST === '1' && process.env.NODE_ENV !== 'test') throw new Error('Testes do aplicativo exigem NODE_ENV=test e dados temporários.');
if (process.env.AUTOMATED_TEST === '1') {
  const testRoot = process.env.PDV_TEST_ROOT;
  if (!testRoot) throw new Error('Execute os testes por npm test.');
  for (const target of [process.env.DB_PATH, process.env.UPLOAD_DIR]) {
    const relative = path.relative(path.resolve(testRoot), target);
    if (relative.startsWith('..') || path.isAbsolute(relative) || !relative) throw new Error('Destino de teste fora da pasta temporária.');
  }
  const profile = path.join(testRoot, 'electron-profile', String(process.pid));
  fs.mkdirSync(profile, {recursive:true});
  app.setPath('userData', profile);
}

configureDiagnosticDirectory(path.join(app.getPath('userData'),'logs'));
let systemManagerService = null;
const bootstrapDiagnostics = new DiagnosticLogger();
function recordProcessError(action, error) {
  const result = (systemManagerService || bootstrapDiagnostics).logEvent({nivel:'CRITICO',modulo:'SISTEMA',acao:action,erro:error instanceof Error?error:new Error(String(error)),mensagem:error?.message||String(error)});
  if(!systemManagerService) app.exit(1);
  return result;
}
process.on('uncaughtException',error=>recordProcessError('PROCESSO_UNCAUGHT_EXCEPTION',error));
process.on('unhandledRejection',error=>recordProcessError('PROCESSO_UNHANDLED_REJECTION',error));

// Inicializa banco de dados SQLite
getDatabase();

// Instancia os serviços de negócio
const authService = new AuthService();
const categoryService = new CategoryService();
const productService = new ProductService();
const saleService = new SaleService();
const creditOrderService = new CreditOrderService();
const reportService = new ReportService();
const promotionService = new PromotionService();
const imageService = new ImageService(path.join(process.env.UPLOAD_DIR, 'produtos'));
const backupService = new BackupService();
const clientService = new ClientService();
const customizationService = new CustomizationService(null, path.join(process.env.UPLOAD_DIR, 'customizacao'), path.join(__dirname, 'public'));
systemManagerService = new SystemManagerService();
const patchService = new PatchService();
const updateService = new UpdateService(null, patchService);
const sessionService = new SessionService(authService, systemManagerService);

// Configura privilégios para o protocolo local media://
protocol.registerSchemesAsPrivileged([
  { scheme: 'media', privileges: { standard: true, secure: true, supportFetchAPI: true, bypassCSP: true } }
]);

let mainWindow = null;
let pendingCloseDecision = null;

// Garante que apenas uma instância do aplicativo rode simultaneamente
const gotTheLock = process.env.AUTOMATED_TEST === '1' || app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    // Sincroniza o ícone do programa com a logo configurada da loja
    try {
      await customizationService.syncAppIconWithLogo();
    } catch (e) {
      console.warn('[CUSTOMIZATION] Aviso ao sincronizar ícone inicial:', e.message);
    }

    // Registra protocolo media:// para carregar uploads e imagens locais com segurança
    protocol.handle('media', (request) => {
      try {
        const filePath = resolveMediaPath(request.url, process.env.UPLOAD_DIR, path.join(__dirname, 'public'));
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
// ROTINAS DE BACKUP AUTOMÁTICO (DINÂMICO CONFORME GERENCIADOR E AO FECHAR)
// ============================================================================
const backupScheduler = new BackupScheduler(async type => {
  const result = await backupService.runAutoBackup(type);
  try {
    systemManagerService.logEvent({
      nivel: 'INFO',
      modulo: 'BACKUP',
      acao: 'BACKUP_AUTO_CONCLUIDO',
      mensagem: `Backup automático (${result.tipo || type}) concluído com sucesso: ${result.nomeArquivo}`,
      contexto: { tipo: result.tipo || type, arquivo: result.nomeArquivo, tamanho: result.tamanho }
    });
  } catch (e) {}
  if (
    mainWindow
    && !mainWindow.isDestroyed()
    && currentSessionUser
    && (currentSessionUser.cargo === 'ADMIN' || currentSessionUser.cargo === 'GERENCIADOR')
  ) {
    mainWindow.webContents.send('backup:auto-completed', result);
  }
  return result;
}, error => {
  systemManagerService.logEvent({nivel:'ERRO',modulo:'BACKUP',acao:'BACKUP_AUTO_ERRO',erro:error});
});

function startAutoBackupRoutine() {
  backupScheduler.start(systemManagerService.getBackupRoutineConfig());
}

function syncWindowsShortcutsIcon(icoPath) {
  if (process.platform !== 'win32' || !icoPath || !fs.existsSync(icoPath)) return;
  if (process.env.AUTOMATED_TEST === '1') return;
  try {
    const candidateDirs = [
      process.env.PUBLIC ? path.join(process.env.PUBLIC, 'Desktop') : 'C:\\Users\\Public\\Desktop',
      process.env.USERPROFILE ? path.join(process.env.USERPROFILE, 'Desktop') : null,
      process.env.ProgramData ? path.join(process.env.ProgramData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'PDV Simples Phystems') : null,
      process.env.ProgramData ? path.join(process.env.ProgramData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Dani Cristina Store • PDV & Gestão') : null,
      process.env.APPDATA ? path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'PDV Simples Phystems') : null,
      process.env.APPDATA ? path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Dani Cristina Store • PDV & Gestão') : null,
      process.env.APPDATA ? path.join(process.env.APPDATA, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar') : null
    ].filter(Boolean);

    for (const dir of candidateDirs) {
      if (!fs.existsSync(dir)) continue;
      let entries = [];
      try { entries = fs.readdirSync(dir); } catch (_e) { continue; }
      for (const entry of entries) {
        if (!entry.toLowerCase().endsWith('.lnk')) continue;
        let lnkPath = path.join(dir, entry);
        try {
          const details = shell.readShortcutLink(lnkPath);
          const lowerTarget = (details.target || '').toLowerCase();
          const lowerEntry = entry.toLowerCase();
          const isOurApp = lowerTarget.includes('pdvsimplesphystems.exe') ||
            lowerTarget.includes('danicristinapdv.exe') ||
            lowerEntry.includes('pdv simples phystems') ||
            lowerEntry.includes('dani cristina pdv');
          if (isOurApp) {
            if (lowerEntry === 'dani cristina pdv.lnk') {
              const renamedPath = path.join(dir, 'PDV Simples Phystems.lnk');
              try {
                fs.renameSync(lnkPath, renamedPath);
                lnkPath = renamedPath;
              } catch (_re) {}
            }
            shell.writeShortcutLink(lnkPath, 'update', {
              target: details.target,
              cwd: details.cwd,
              args: details.args || '',
              description: details.description || 'PDV Simples Phystems',
              icon: icoPath,
              iconIndex: 0
            });
          }
        } catch (_e) {}
      }
    }
  } catch (e) {
    console.warn('[MAIN] Aviso ao atualizar atalhos do Windows:', e.message);
  }
}

function updateWindowIcon(iconPathOrBuffer) {
  const taskbarIcoPath = customizationService.getActiveTaskbarIcoPath?.() ||
    (typeof iconPathOrBuffer === 'string' ? iconPathOrBuffer : customizationService.getActiveAppIconPath());
  const pngPath = customizationService.getActiveAppPngPath?.() || taskbarIcoPath;

  syncWindowsShortcutsIcon(taskbarIcoPath);

  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    if (process.platform === 'win32' && taskbarIcoPath && fs.existsSync(taskbarIcoPath)) {
      const iconTag = path.basename(taskbarIcoPath, path.extname(taskbarIcoPath));
      mainWindow.setAppDetails({
        appId: `Phystems.PDVSimplesPhystems.${iconTag}`,
        appIconPath: taskbarIcoPath,
        appIconIndex: 0,
        relaunchCommand: `"${process.execPath}"`,
        relaunchDisplayName: 'PDV Simples Phystems'
      });
    }
    let img = null;
    if (Buffer.isBuffer(iconPathOrBuffer)) {
      img = nativeImage.createFromBuffer(iconPathOrBuffer);
    } else if (pngPath && fs.existsSync(pngPath)) {
      img = nativeImage.createFromBuffer(fs.readFileSync(pngPath));
    } else if (taskbarIcoPath && fs.existsSync(taskbarIcoPath)) {
      img = nativeImage.createFromPath(taskbarIcoPath);
    }
    if (img && !img.isEmpty()) {
      mainWindow.setIcon(img);
    }
  } catch (e) {
    console.warn('[MAIN] Falha ao atualizar ícone da janela:', e.message);
  }
}

function createWindow() {
  const appIconPath = customizationService.getActiveTaskbarIcoPath?.() || customizationService.getActiveAppIconPath();
  mainWindow = new BrowserWindow({
    show: process.env.AUTOMATED_TEST !== '1',
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 700,
    title: 'PDV Simples Phystems',
    icon: appIconPath,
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

  updateWindowIcon(appIconPath);

  // Carrega a interface via sistema de arquivos local
  mainWindow.loadFile(path.join(__dirname, 'public', 'index.html'));

  if (process.env.AUTOMATED_TEST === '1') {
    mainWindow.webContents.once('did-finish-load', async () => {
      try {
        const testScript = process.env.TEST_SCRIPT;
        if (testScript) {
          const mod = await import(pathToFileURL(path.resolve(testScript)).href);
          if (mod.runTests) {
            await mod.runTests(mainWindow);
          }
        }
        app.exit(0);
      } catch (err) {
        console.error('[TESTS ERROR]', err);
        app.exit(1);
      }
    });
  } else {
    // Verificação silenciosa de atualizações no GitHub ao iniciar o aplicativo
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const config = updateService.getConfig();
          if (config.autoCheckOnStartup) {
            const updateRes = await updateService.checkForUpdates();
            if (updateRes && updateRes.hasUpdate && mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('update:available', updateRes);
            }
          }
        } catch (e) {
          console.warn('[UPDATE SERVICE] Verificação silenciosa inicial ignorada:', e.message);
        }
      }, 3500);
    });
  }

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
    e.preventDefault();
    if (isClosingWithBackup) return;
    isClosingWithBackup = true;
    backupScheduler.stop();
    let shouldClose = true;
    try {
      await backupScheduler.waitForIdle();
      if (systemManagerService.getBackupRoutineConfig().backup_ao_fechar) {
        mainWindow.webContents.send('app:closing-status','Salvando cópia de segurança antes de fechar...');
        await backupService.runAutoBackup('FECHAMENTO');
      }
    } catch (error) {
      systemManagerService.logEvent({nivel:'ERRO',modulo:'BACKUP',acao:'BACKUP_FECHAMENTO_ERRO',erro:error});
      shouldClose = await new Promise(resolve => {
        pendingCloseDecision = resolve;
        mainWindow.webContents.send('app:closing-backup-error',error.message);
      });
    } finally {
      if (shouldClose) {
        closeDatabase();
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.destroy();
        app.quit();
      } else {
        isClosingWithBackup = false;
        startAutoBackupRoutine();
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('app:closing-status','Backup não concluído. O sistema continua aberto.');
      }
    }
  });

  mainWindow.webContents.on('did-fail-load', (_event,code,description,_url,isMainFrame)=>{
    if(isMainFrame&&code!==-3)systemManagerService.logEvent({nivel:'ERRO',modulo:'UI',acao:'FALHA_CARREGAR_INTERFACE',mensagem:description,contexto:{code},origem:'renderer'});
  });
  mainWindow.on('unresponsive',()=>systemManagerService.logEvent({nivel:'ERRO',modulo:'UI',acao:'INTERFACE_SEM_RESPOSTA',mensagem:'A interface parou de responder',origem:'renderer'}));

  mainWindow.on('closed', () => {
    if (pendingCloseDecision) { pendingCloseDecision(false); pendingCloseDecision = null; }
    mainWindow = null;
  });
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    systemManagerService.logEvent({nivel:'CRITICO',modulo:'UI',acao:'RENDERER_ENCERRADO',mensagem:'A interface foi encerrada inesperadamente',contexto:{reason:details.reason,exitCode:details.exitCode},origem:'renderer'});
    if (pendingCloseDecision) { pendingCloseDecision(false); pendingCloseDecision = null; }
  });
}

// ============================================================================
// HELPER: Validação de Token e Papel de Usuário
// ============================================================================
let currentSessionUser = null;

function getUserFromToken(token) {
  return sessionService.getUser(token);
}

function requireAuth(token) {
  if (backupService._restoring) throw new Error('Restauração de dados em andamento. Aguarde a conclusão.');
  const user = getUserFromToken(token);
  if (!user) {
    throw new Error('Não autorizado. Faça login novamente.');
  }
  return user;
}

function requireAdmin(token) {
  const user = requireAuth(token);
  if (user.cargo !== 'ADMIN' && user.cargo !== 'GERENCIADOR') {
    throw new Error('Acesso negado. Ação restrita para administradores.');
  }
  return user;
}

function requireGerenciador(token) {
  const user = requireAuth(token);
  if (user.cargo !== 'GERENCIADOR') {
    throw new Error('Acesso negado. Ação restrita exclusivamente ao Gerenciador de Sistema.');
  }
  return user;
}

const ipcContext = new AsyncLocalStorage();
function ipcFailure(error) {
  const context=ipcContext.getStore();
  if(context && !context.recorded && context.channel!=='gerenciador:logs:registrar'){
    context.recorded=true;
    const saved=systemManagerService.logEvent({
      nivel:classifyOperationError(error),
      modulo:context.module,
      acao:'FALHA_'+context.channel.replace(/[^a-z0-9]/gi,'_'),
      erro:error,
      contexto:context.parameters,
      usuarioId:context.user?.id??null,
      ator:context.user?{tipo:context.user.cargo,id:context.user.id}:null,
      operacao:{
        id:context.id,
        canal:context.channel,
        duracao_ms:Math.round(performance.now()-context.start),
        sessao:context.session
      }
    });
    if(saved.sucesso&&!context.sender.isDestroyed())context.sender.send('diagnostic:recorded',{message:error?.message,id:context.id});
  }
  return {sucesso:false,erro:error?.message||'Falha na operação',diagnosticoId:context?.id};
}
function handleIpc(channel, handler) {
  ipcMain.handle(channel,async(event,...args)=>{
    const token=typeof args.at(-1)==='string'?args.at(-1):null;
    const modules={auth:'AUTH',admin:'AUTH',produtos:'ESTOQUE',categorias:'ESTOQUE',vendas:'PDV',pdv:'PDV',clientes:'CREDIARIO',parcelas:'CREDIARIO',relatorios:'RELATORIOS',backup:'BACKUP',customizacao:'CUSTOMIZACAO',promocoes:'PROMOCOES'};
    const context={
      channel,
      module:/^vendas:(editar-pedido|preparar-edicao)$/.test(channel)?'CREDIARIO':modules[channel.split(':')[0]]||'SISTEMA',
      parameters:diagnosticContext(args,channel),
      user:getUserFromToken(token),
      id:randomUUID(),
      session:sessionService.sessionId,
      start:performance.now(),
      recorded:false,
      sender:event.sender
    };
    return ipcContext.run(context,async()=>{
      try{
        const result=await handler(event,...args);
        if(result?.sucesso===false&&result.erro&&!result.cancelado&&!context.recorded&&channel!=='gerenciador:logs:registrar'){
          return {...result,...ipcFailure(new Error(result.erro))};
        }
        return result;
      }
      catch(error){return ipcFailure(error);}
    });
  });
}

// ============================================================================
// CANAIS IPC: AUTENTICAÇÃO E USUÁRIOS
// ============================================================================
handleIpc('auth:login', async (event, { username, senha }) => {
  try {
    const cleanUser = (username || '').trim().toLowerCase();
    if (cleanUser === 'gerenciador') {
      const masterRes = systemManagerService.login(username, senha);
      sessionService.start(masterRes);
      currentSessionUser = masterRes.usuario;
      return { sucesso: true, dados: masterRes };
    }
    const result = authService.login(username, senha);
    sessionService.start(result);
    currentSessionUser = result.usuario;
    return { sucesso: true, dados: result };
  } catch (error) {

    return ipcFailure(error);
  }
});

handleIpc('auth:logout', async () => {
  sessionService.end();
  currentSessionUser = null;
  return { sucesso: true };
});

handleIpc('auth:me', async (event, token) => {
  try {
    const user = requireAuth(token);
    return { sucesso: true, usuario: user };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('admin:usuarios:list', async (event, token) => {
  try {
    requireAdmin(token);
    const db = getDatabase();
    const usuarios = db.prepare(`
      SELECT id, nome, username, cargo, ativo, criado_em, atualizado_em
      FROM usuarios
      WHERE cargo != 'GERENCIADOR'
      ORDER BY id DESC
    `).all();
    return { sucesso: true, usuarios };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('admin:usuarios:create', async (event, { nome, username, senha, cargo }, token) => {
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

    return ipcFailure(error);
  }
});

handleIpc('admin:usuarios:update-senha', async (event, { targetUserId, novaSenha, adminSenha, senhaAdminAtual }, token) => {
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

    return ipcFailure(error);
  }
});

handleIpc('admin:usuarios:deactivate', async (event, { targetUserId }, token) => {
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
    return ipcFailure(error);
  }
});

handleIpc('admin:usuarios:delete', async (event, { targetUserId }, token) => {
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
      db.prepare('UPDATE crediario_pagamentos SET usuario_id = NULL WHERE usuario_id = ?').run(targetUserId);
      db.prepare('UPDATE auditoria_logs SET usuario_id = NULL WHERE usuario_id = ?').run(targetUserId);

      // 3. Excluir literalmente o usuário
      db.prepare('DELETE FROM usuarios WHERE id = ?').run(targetUserId);

      authService.logAudit(adminUser.id, 'EXCLUSAO_USUARIO', `Excluído definitivamente operador ID ${targetUserId} (@${user.username} - ${user.nome})`);
    })();

    return { sucesso: true, mensagem: `Operador @${user.username} excluído com sucesso.` };
  } catch (error) {

    return ipcFailure(error);
  }
});

// ============================================================================
// CANAIS IPC: CATEGORIAS
// ============================================================================
handleIpc('categorias:list', async (event, token) => {
  try {
    requireAuth(token);
    const categorias = categoryService.listCategories(false);
    return { sucesso: true, categorias };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('categorias:create', async (event, dados, token) => {
  try {
    requireAdmin(token);
    const cat = categoryService.createCategory(dados);
    return { sucesso: true, categoria: cat };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('categorias:update', async (event, { id, dados }, token) => {
  try {
    requireAdmin(token);
    const cat = categoryService.updateCategory(id, dados);
    return { sucesso: true, categoria: cat };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('categorias:delete', async (event, id, token) => {
  try {
    requireAdmin(token);
    categoryService.deleteCategory(id);
    return { sucesso: true };
  } catch (error) {
    return ipcFailure(error);
  }
});

// ============================================================================
// CANAIS IPC: PRODUTOS & ESTOQUE
// ============================================================================
handleIpc('produtos:list', async (event, params, token) => {
  try {
    const user = requireAuth(token);
    const result = productService.listProducts(params, user.cargo);
    return { sucesso: true, ...result };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('produtos:get-by-id', async (event, id, token) => {
  try {
    const user = requireAuth(token);
    const produto = productService.getProductById(id, user.cargo);
    return { sucesso: true, produto };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('produtos:create', async (event, dados, token) => {
  try {
    const user = requireAdmin(token);
    const produto = productService.createProduct({ ...dados, usuario_id: user.id }, user.cargo);
    try {
      systemManagerService.logEvent({
        nivel: 'INFO',
        modulo: 'ESTOQUE',
        acao: 'PRODUTO_CRIADO',
        mensagem: `Produto "${produto.nome}" cadastrado com sucesso (ID: ${produto.id})`,
        contexto: { id: produto.id, nome: produto.nome, preco: produto.preco_venda, estoque: produto.estoque_atual },
        usuarioId: user.id
      });
    } catch (e) {}
    return { sucesso: true, produto };
  } catch (error) {

    return ipcFailure(error);
  }
});

handleIpc('produtos:update', async (event, { id, dados }, token) => {
  try {
    const user = requireAdmin(token);
    const produto = productService.updateProduct(id, dados, user.cargo);
    return { sucesso: true, produto };
  } catch (error) {

    return ipcFailure(error);
  }
});

handleIpc('produtos:delete', async (event, id, token) => {
  try {
    const user = requireAdmin(token);
    productService.deleteProduct(id);
    try {
      systemManagerService.logEvent({
        nivel: 'AVISO',
        modulo: 'ESTOQUE',
        acao: 'PRODUTO_EXCLUIDO',
        mensagem: `Produto #${id} excluído do catálogo pelo administrador ${user.nome}`,
        contexto: { id },
        usuarioId: user.id
      });
    } catch (e) {}
    return { sucesso: true };
  } catch (error) {

    return ipcFailure(error);
  }
});

handleIpc('produtos:movimentar-estoque', async (event, { produto_id, tipo, quantidade, motivo }, token) => {
  try {
    const user = requireAdmin(token);
    const result = productService.moveStock({ produto_id, tipo, quantidade, motivo, usuario_id: user.id });
    try {
      systemManagerService.logEvent({
        nivel: 'INFO',
        modulo: 'ESTOQUE',
        acao: 'MOVIMENTACAO_ESTOQUE',
        mensagem: `Ajuste manual de estoque no item #${produto_id}: ${tipo} ${quantidade} un. (${motivo})`,
        contexto: { produto_id, tipo, quantidade, motivo },
        usuarioId: user.id
      });
    } catch (e) {}
    return { sucesso: true, movimentacao: result, ...result };
  } catch (error) {

    return ipcFailure(error);
  }
});

handleIpc('produtos:metricas-estoque', async (event, token) => {
  try {
    const user = requireAdmin(token);
    const metricas = productService.getStockMetrics(user.cargo);
    return { sucesso: true, metricas };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('produtos:visao-geral-estoque', async (event, token) => {
  try {
    const user = requireAuth(token);
    const dados = productService.getStockOverview(user.cargo);
    return { sucesso: true, dados };
  } catch (error) {
    return ipcFailure(error);
  }
});

// ============================================================================
// CANAL IPC: UPLOAD E PROCESSAMENTO DE IMAGEM WEBP VIA SHARP
// ============================================================================
handleIpc('produtos:upload-imagem', async (event, { base64Data, filename }, token) => {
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
    return ipcFailure(error);
  }
});

// ============================================================================
// CANAIS IPC: FRENTE DE CAIXA (PDV), VENDAS & ESTORNO
// ============================================================================
handleIpc('pdv:processar-venda', async (event, dados, token) => {
  try {
    const user = requireAuth(token);
    const venda = saleService.createSale({ ...dados, usuario_id: user.id, exigir_cliente_parcelado: true });
    try {
      systemManagerService.logEvent({
        nivel: 'INFO',
        modulo: 'PDV',
        acao: 'VENDA_CONCLUIDA',
        mensagem: `Venda #${venda.id} finalizada com sucesso no valor de R$ ${(venda.total_liquido || 0).toFixed(2)} (${venda.forma_pagamento})`,
        contexto: {
          vendaId: venda.id,
          totalLiquido: venda.total_liquido,
          formaPagamento: venda.forma_pagamento,
          itensQtd: dados.itens?.length,
          clienteId: dados.cliente_id || null
        },
        usuarioId: user.id
      });
    } catch (e) {}
    const dadosPublicos = user.cargo === 'CAIXA' ? {...venda, itens:venda.itens.map(({preco_custo_unitario,...item})=>item)} : venda;
    return { sucesso: true, dados: dadosPublicos };
  } catch (error) {

    return ipcFailure(error);
  }
});

handleIpc('vendas:get-by-id', async (event, id, token) => {
  try {
    requireAuth(token);
    const venda = saleService.getSaleById(id);
    return { sucesso: true, venda };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('vendas:preparar-edicao', async (event, id, token) => {
  try {
    requireAdmin(token);
    return { sucesso: true, pedido: creditOrderService.prepareOrder(id) };
  } catch (error) { return ipcFailure(error); }
});

handleIpc('vendas:editar-pedido', async (event, dados, token) => {
  try {
    const user = requireAdmin(token);
    return { sucesso: true, pedido: creditOrderService.updateOrder({ ...dados, usuario_id: user.id }) };
  } catch (error) {

    return ipcFailure(error);
  }
});

handleIpc('vendas:preparar-estorno', async (event, vendaId, token) => {
  try {
    requireAdmin(token);
    const dados = saleService.previewRefund(vendaId);
    return { sucesso: true, dados };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('vendas:estornar', async (event, dados, token) => {
  const {
    vendaId,
    venda_id,
    adminSenha,
    justificativa,
    motivo,
    senhaAdminAtual,
    origem = 'HISTORICO_VENDAS',
    idempotency_key = null,
    restituicao = null
  } = dados || {};
  const targetVendaId = vendaId ?? venda_id;
  const refundReason = motivo ?? justificativa;
  try {
    const user = requireAdmin(token);
    if (!authService.verifyAdminPassword(user.id, senhaAdminAtual ?? adminSenha)) {
      throw new Error('Senha do administrador incorreta.');
    }
    const resultado = saleService.refundSale({
      venda_id: targetVendaId,
      motivo: refundReason,
      admin_id: user.id,
      origem,
      idempotency_key,
      restituicao
    });
    try {
      systemManagerService.logEvent({
        nivel: 'AVISO',
        modulo: resultado.origem === 'CREDIARIO_CLIENTE' ? 'CREDIARIO' : 'PDV',
        acao: 'VENDA_ESTORNADA',
        mensagem: `Venda #${targetVendaId} estornada pelo administrador ${user.nome}. Motivo: ${refundReason}`,
        contexto: {
          vendaId: targetVendaId,
          motivo: refundReason,
          origem: resultado.origem,
          valor_divida_cancelada: resultado.valor_divida_cancelada,
          valor_a_restituir: resultado.valor_a_restituir,
          valor_restituido: resultado.valor_restituido,
          status_restituicao: resultado.status_restituicao
        },
        usuarioId: user.id
      });
    } catch (e) {}
    return { sucesso: true, ...resultado };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('vendas:confirmar-restituicao', async (event, dados, token) => {
  const {
    vendaId,
    venda_id,
    devolucaoId,
    devolucao_id,
    valor = null,
    forma_restituicao,
    referencia = null,
    observacao = null,
    senhaAdminAtual,
    adminSenha,
    idempotency_key = null
  } = dados || {};
  try {
    const user = requireAdmin(token);
    if (!authService.verifyAdminPassword(user.id, senhaAdminAtual ?? adminSenha)) {
      throw new Error('Senha do administrador incorreta.');
    }
    const resultado = saleService.confirmRefundRestitution({
      venda_id: vendaId ?? venda_id ?? null,
      devolucao_id: devolucaoId ?? devolucao_id ?? null,
      valor,
      forma_restituicao,
      referencia,
      observacao,
      admin_id: user.id,
      idempotency_key
    });
    try {
      systemManagerService.logEvent({
        nivel: 'AVISO',
        modulo: 'CREDIARIO',
        acao: 'RESTITUICAO_ESTORNO_CONFIRMADA',
        mensagem: `Restituição de R$ ${Number(resultado.valor_confirmado || 0).toFixed(2)} da Venda #${resultado.venda_id} confirmada via ${resultado.forma_restituicao} por ${user.nome}.`,
        contexto: {
          vendaId: resultado.venda_id,
          devolucaoId: resultado.devolucao_id,
          restituicaoId: resultado.restituicao_id,
          valor_confirmado: resultado.valor_confirmado,
          forma_restituicao: resultado.forma_restituicao,
          status_restituicao: resultado.status_restituicao
        },
        usuarioId: user.id
      });
    } catch (e) {}
    return { sucesso: true, ...resultado };
  } catch (error) {
    return ipcFailure(error);
  }
});

// ============================================================================
// CANAIS IPC: PROMOÇÕES DINÂMICAS
// ============================================================================
handleIpc('promocoes:list', async (event, token) => {
  try {
    requireAuth(token);
    const promocoes = promotionService.listPromotions();
    return { sucesso: true, promocoes };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('promocoes:get', async (event, id, token) => {
  try {
    requireAuth(token);
    const promocao = promotionService.getPromotionById(id);
    return { sucesso: true, promocao };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('promocoes:create', async (event, dados, token) => {
  try {
    requireAdmin(token);
    const promo = promotionService.createPromotion(dados);
    return { sucesso: true, promocao: promo };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('promocoes:update', async (event, dados, token) => {
  try {
    requireAdmin(token);
    const promo = promotionService.updatePromotion(dados);
    return { sucesso: true, promocao: promo };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('promocoes:delete', async (event, id, token) => {
  try {
    requireAdmin(token);
    promotionService.deletePromotion(id);
    return { sucesso: true };
  } catch (error) {
    return ipcFailure(error);
  }
});

// ============================================================================
// CANAIS IPC: CLIENTES & CREDIÁRIO
// ============================================================================
handleIpc('clientes:list', async (event, params, token) => {
  try {
    requireAuth(token);
    const result = clientService.listClients(params);
    return { sucesso: true, ...result };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('clientes:search', async (event, busca, token) => {
  try {
    requireAuth(token);
    const clientes = clientService.searchClients(busca);
    return { sucesso: true, clientes };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('clientes:get-by-id', async (event, id, token) => {
  try {
    requireAuth(token);
    const cliente = clientService.getClientById(id);
    return { sucesso: true, cliente };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('clientes:create', async (event, dados, token) => {
  try {
    requireAuth(token);
    const cliente = clientService.createClient(dados);
    return { sucesso: true, cliente };
  } catch (error) {

    return ipcFailure(error);
  }
});

handleIpc('clientes:update', async (event, { id, dados }, token) => {
  try {
    requireAuth(token);
    const cliente = clientService.updateClient(id, dados);
    return { sucesso: true, cliente };
  } catch (error) {

    return ipcFailure(error);
  }
});

handleIpc('clientes:deactivate', async (event, id, token) => {
  try {
    requireAdmin(token);
    const resultado = clientService.deactivateClient(id);
    return { sucesso: true, ...resultado };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('clientes:historico', async (event, { id, params }, token) => {
  try {
    requireAuth(token);
    const historico = clientService.getClientHistory(id, params);
    return { sucesso: true, ...historico };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('clientes:parcelas', async (event, { id, status }, token) => {
  try {
    requireAuth(token);
    const parcelas = clientService.getClientParcelas(id, { status });
    const parcelas_agrupadas = clientService.groupParcelasByDueDate(parcelas);
    const recebimentos = clientService.getClientCrediarioPagamentos(id, { limit: 30 });
    return { sucesso: true, parcelas, parcelas_agrupadas, recebimentos };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('clientes:crediario-pagamentos', async (event, { id, limit }, token) => {
  try {
    requireAuth(token);
    const recebimentos = clientService.getClientCrediarioPagamentos(id, { limit });
    return { sucesso: true, recebimentos };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('clientes:lembretes-vencimento', async (event, params, token) => {
  try {
    requireAuth(token);
    const lembretes = clientService.getUpcomingDueParcelas(params);
    return { sucesso: true, lembretes };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('parcelas:pagar', async (event, { parcelaId, forma_pagamento = null, observacao = null }, token) => {
  try {
    const user = requireAuth(token);
    const resultado = clientService.payParcela(parcelaId, user.id, { forma_pagamento, observacao });
    return { sucesso: true, ...resultado };
  } catch (error) {

    return ipcFailure(error);
  }
});

handleIpc('parcelas:pagar-lote', async (event, { parcelaIds, forma_pagamento = null, observacao = null }, token) => {
  try {
    const user = requireAuth(token);
    const resultado = clientService.payParcelasBatch(parcelaIds, user.id, { forma_pagamento, observacao });
    return { sucesso: true, ...resultado };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('crediario:receber-avulso', async (event, dados, token) => {
  try {
    const user = requireAuth(token);
    const resultado = clientService.receiveAvulsoPayment({
      cliente_id: dados?.cliente_id,
      valor: dados?.valor,
      usuario_id: user.id,
      forma_pagamento: dados?.forma_pagamento ?? null,
      observacao: dados?.observacao ?? null,
      data_vencimento_inicial: dados?.data_vencimento_inicial ?? null
    });
    return { sucesso: true, ...resultado };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('parcelas:atualizar-vencidas', async (event, token) => {
  try {
    requireAuth(token);
    const resultado = clientService.updateOverdueParcelas();
    return { sucesso: true, ...resultado };
  } catch (error) {
    return ipcFailure(error);
  }
});

// ============================================================================
// CANAIS IPC: RELATÓRIOS & DASHBOARD ANALÍTICO
// ============================================================================
handleIpc('relatorios:vendas', async (event, params, token) => {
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
    return ipcFailure(error);
  }
});

handleIpc('relatorios:exportar-csv', async (event, params, token) => {
  try {
    requireAdmin(token);
    const csv = reportService.exportSalesReportCsv(params);
    return { sucesso: true, csv };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('relatorios:estoque-movimentacoes', async (event, params, token) => {
  try {
    requireAdmin(token);
    const dados = reportService.getStockMovementsReport(params);
    return { sucesso: true, dados };
  } catch (error) {

    return ipcFailure(error);
  }
});

handleIpc('relatorios:estoque-movimentacao-detalhe', async (event, id, token) => {
  try {
    requireAdmin(token);
    const dados = reportService.getStockMovementDetails(id);
    return { sucesso: true, dados };
  } catch (error) {

    return ipcFailure(error);
  }
});

handleIpc('relatorios:estoque-exportar-csv', async (event, params, token) => {
  try {
    requireAdmin(token);
    const csv = reportService.exportStockMovementsCsv(params);
    return { sucesso: true, csv };
  } catch (error) {

    return ipcFailure(error);
  }
});


// ============================================================================
// CANAL IPC: DIÁLOGO NATIVO DE ARQUIVO (SELEÇÃO DE IMAGEM)
// ============================================================================
handleIpc('dialog:selecionar-imagem', async () => {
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
    return ipcFailure(error);
  }
});

// ============================================================================
// CANAIS IPC: BACKUP E RESTAURAÇÃO DE DADOS (ADMIN)
// ============================================================================
handleIpc('backup:gerar', async (event, token) => {
  try {
    requireAdmin(token);

    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}`;
    const defaultFilename = `Backup_PDVSimplesPhystems_${dateStr}.pdvbackup`;

    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Salvar Cópia de Segurança do PDV',
      defaultPath: path.join(app.getPath('documents'), defaultFilename),
      filters: [
        { name: 'Backup PDV Simples Phystems (*.pdvbackup)', extensions: ['pdvbackup'] },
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

    return ipcFailure(error);
  }
});

handleIpc('backup:restaurar', async (event, token) => {
  try {
    requireAdmin(token);

    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Selecionar Arquivo de Backup para Restauração',
      properties: ['openFile'],
      filters: [
        { name: 'Backup PDV Simples Phystems (*.pdvbackup, *.zip)', extensions: ['pdvbackup', 'zip'] },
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

    return ipcFailure(error);
  }
});

// ============================================================================
// CANAIS IPC: ROTINAS DE BACKUP AUTOMÁTICO E CONFIGURAÇÃO DE DIRETÓRIO (ADMIN)
// ============================================================================
handleIpc('backup:auto:status', async (event, token) => {
  try {
    requireAdmin(token);
    const status = backupService.getAutoBackupStatus();
    return { sucesso: true, ...status };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('backup:auto:listar', async (event, token) => {
  try {
    requireAdmin(token);
    const backups = backupService.listAutoBackups();
    return { sucesso: true, backups };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('backup:auto:executar-agora', async (event, token) => {
  try {
    requireAdmin(token);
    const res = await backupService.runAutoBackup('MANUAL');
    return { sucesso: true, backup: res };
  } catch (error) {

    return ipcFailure(error);
  }
});

handleIpc('backup:auto:selecionar-pasta', async (event, token) => {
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
    return ipcFailure(error);
  }
});

handleIpc('backup:auto:reset-pasta', async (event, token) => {
  try {
    requireAdmin(token);
    const pastaPadrao = backupService.resetAutoBackupDir();
    return { sucesso: true, pastaDestino: pastaPadrao };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('backup:auto:abrir-pasta', async (event, token) => {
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
    return ipcFailure(error);
  }
});

handleIpc('backup:auto:restaurar', async (event, caminhoArquivo, token) => {
  try {
    requireAdmin(token);
    if (!caminhoArquivo || !fs.existsSync(caminhoArquivo)) {
      throw new Error('Arquivo de backup selecionado não foi encontrado.');
    }
    const restoreResult = await backupService.restoreBackup(caminhoArquivo);
    return restoreResult;
  } catch (error) {

    return ipcFailure(error);
  }
});

// ============================================================================
// CONTROLES DE JANELA BORDERLESS (Minimizar, Maximizar, Fechar)
// ============================================================================
handleIpc('app:closing-backup-decision', (event, shouldClose) => {
  if (!pendingCloseDecision || !mainWindow || event.sender !== mainWindow.webContents || typeof shouldClose !== 'boolean') return { sucesso:false };
  const resolve = pendingCloseDecision;
  pendingCloseDecision = null;
  resolve(shouldClose);
  return { sucesso:true };
});

handleIpc('window:minimize', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.minimize();
  }
});

handleIpc('window:maximize', () => {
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

handleIpc('window:close', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.close();
  }
});

handleIpc('window:is-maximized', () => {
  return (mainWindow && !mainWindow.isDestroyed()) ? mainWindow.isMaximized() : false;
});

// ============================================================================
// CANAIS IPC: PERSONALIZAÇÃO VISUAL, CORES E TEMAS (EXCLUSIVO GERENCIADOR)
// ============================================================================
handleIpc('customizacao:get-config', async () => {
  try {
    const config = customizationService.getThemeConfig();
    return { sucesso: true, dados: config };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('customizacao:save-config', async (event, config, token) => {
  try {
    const user = requireGerenciador(token);
    const updated = customizationService.saveThemeConfig(config, user.id);
    await customizationService.syncAppIconWithLogo();
    const iconPath = customizationService.getActiveAppIconPath();
    updateWindowIcon(iconPath);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('customizacao:icon-updated', {
        iconUrl: updated.logoUrl,
        timestamp: Date.now()
      });
    }
    return { sucesso: true, dados: updated };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('customizacao:reset-default', async (event, token) => {
  try {
    const user = requireGerenciador(token);
    const dados = customizationService.resetToDefault(user.id);
    const iconPath = customizationService.getActiveAppIconPath();
    updateWindowIcon(iconPath);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('customizacao:icon-updated', {
        iconUrl: dados.logoUrl,
        timestamp: Date.now()
      });
    }
    return { sucesso: true, dados };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('customizacao:upload-logo', async (event, { base64Data, filename }, token) => {
  try {
    requireGerenciador(token);
    if (!base64Data) {
      throw new Error('Nenhuma imagem enviada para a logo.');
    }
    const cleanBase64 = base64Data.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    const resultado = await customizationService.saveLogo(buffer, filename || 'logo');
    const iconPath = customizationService.getActiveAppIconPath();
    updateWindowIcon(iconPath);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('customizacao:icon-updated', {
        iconUrl: resultado.logoUrl,
        timestamp: Date.now()
      });
    }
    return { sucesso: true, ...resultado };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('customizacao:upload-login-bg', async (event, { base64Data, filename }, token) => {
  try {
    requireGerenciador(token);
    if (!base64Data) {
      throw new Error('Nenhuma imagem enviada para o fundo do login.');
    }
    const cleanBase64 = base64Data.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    const resultado = await customizationService.saveLoginBackground(buffer, filename || 'login_bg');
    return { sucesso: true, ...resultado };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('customizacao:extrair-cores', async (event, { base64Data }, token) => {
  try {
    requireGerenciador(token);
    if (!base64Data) {
      throw new Error('Nenhuma imagem fornecida para extração de cores.');
    }
    const cleanBase64 = base64Data.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    const resultado = await customizationService.extractColorsFromBuffer(buffer);
    return { sucesso: true, ...resultado };
  } catch (error) {
    return ipcFailure(error);
  }
});

// ============================================================================
// CANAIS IPC: GERENCIADOR DE SISTEMA (NÍVEL MASTER • INFRAESTRUTURA & LICENÇA)
// ============================================================================
handleIpc('gerenciador:login', async (event, { username, senha }) => {
  try {
    const result = systemManagerService.login(username, senha);
    sessionService.start(result);
    currentSessionUser = result.usuario;
    return { sucesso: true, dados: result };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('gerenciador:update-senha', async (event, { senhaAtual, novaSenha, novoUsername }, token) => {
  try {
    requireGerenciador(token);
    const res = systemManagerService.updateMasterPassword(senhaAtual, novaSenha, novoUsername);
    return { sucesso: true, ...res };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('gerenciador:licenca:get', async (event, token) => {
  try {
    requireGerenciador(token);
    const licenca = systemManagerService.getLicenseInfo();
    return { sucesso: true, licenca };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('gerenciador:licenca:ativar', async (event, { chave, titular, documento }, token) => {
  try {
    requireGerenciador(token);
    const licenca = systemManagerService.activateLicense(chave, titular, documento);
    return { sucesso: true, licenca, mensagem: 'Chave de licença ativada com sucesso!' };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('gerenciador:backup-rotina:get', async (event, token) => {
  try {
    requireGerenciador(token);
    const config = systemManagerService.getBackupRoutineConfig();
    return { sucesso: true, config };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('gerenciador:backup-rotina:save', async (event, cfg, token) => {
  try {
    requireGerenciador(token);
    const config = systemManagerService.saveBackupRoutineConfig(cfg);
    startAutoBackupRoutine(); // Re-sincroniza o temporizador em tempo de execução
    return { sucesso: true, config, mensagem: 'Rotina de backup atualizada e sincronizada com sucesso!' };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('gerenciador:logs:list', async (event, options, token) => {
  try {
    requireGerenciador(token);
    const dados = systemManagerService.getSystemLogs(options);
    return { sucesso: true, ...dados };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('gerenciador:logs:limpar', async (event, dias, token) => {
  try {
    requireGerenciador(token);
    const res = systemManagerService.clearOldLogs(dias);
    return { sucesso: true, ...res };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('gerenciador:diagnostico:get', async (event, token) => {
  try {
    requireGerenciador(token);
    const diagnostico = systemManagerService.getSystemDiagnostics();
    return { sucesso: true, diagnostico };
  } catch (error) {
    return ipcFailure(error);
  }
});

const remoteLogWindow={start:Date.now(),count:0};
handleIpc('gerenciador:logs:registrar', async (event, payload, token) => {
  try {
    if(event.sender!==mainWindow?.webContents)return {sucesso:false,erro:'Origem de diagnóstico inválida.'};
    const user=getUserFromToken(token);
    const allowed=['FRONTEND_WINDOW_ERROR','FRONTEND_UNHANDLED_REJECTION','FRONTEND_CAUGHT_ERROR'];
    if(!payload||!allowed.includes(payload.acao))return {sucesso:false,erro:'Tipo de diagnóstico inválido.'};
    const now=Date.now();
    if(now-remoteLogWindow.start>60000){remoteLogWindow.start=now;remoteLogWindow.count=0;}
    if(++remoteLogWindow.count>60)return {sucesso:false,erro:'Limite de diagnósticos por minuto atingido.'};
    return systemManagerService.logEvent({nivel:'ERRO',modulo:'UI',acao:payload.acao,mensagem:payload.mensagem,erro:payload.erro,
      contexto:{tela:payload.contexto?.tela,modal:payload.contexto?.modal,operacao:payload.contexto?.operacao},
      origem:'renderer',usuarioId:user?.id??null,ator:{tipo:user?.cargo||'ANONIMO',id:user?.id??null},operacao:{sessao:user?sessionService.sessionId:null}});
  } catch (error) {
    return ipcFailure(error);
  }
});

// ============================================================================
// CANAIS IPC: ATUALIZAÇÕES INCREMENTAIS & PATCHES (SEM PERDA DE DADOS)
// ============================================================================
handleIpc('patch:selecionar-arquivo', async () => {
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Selecionar Pacote de Atualização (Patch)',
      properties: ['openFile'],
      filters: [
        { name: 'Pacotes de Patch (.phypatch, .zip)', extensions: ['phypatch', 'zip'] },
        { name: 'Todos os Arquivos', extensions: ['*'] }
      ]
    });

    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return { cancelado: true, sucesso: false };
    }

    const filePath = result.filePaths[0];
    const info = await patchService.inspectPatch(filePath);
    return {
      cancelado: false,
      sucesso: true,
      caminho: filePath,
      info
    };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('patch:inspecionar', async (event, caminho) => {
  try {
    const info = await patchService.inspectPatch(caminho);
    return { sucesso: true, info };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('patch:aplicar', async (event, caminho, token) => {
  try {
    requireGerenciador(token);
    const user = getUserFromToken(token);
    const resultado = await patchService.applyPatch(caminho, user ? user.id : 0);
    return resultado;
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('patch:gerar', async (event, opcoes, token) => {
  try {
    requireGerenciador(token);
    const resultado = await patchService.createPatchPackage(opcoes);
    return resultado;
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('patch:historico', async (event, token) => {
  try {
    requireGerenciador(token);
    const info = patchService.getCurrentVersionInfo();
    return { sucesso: true, dados: info };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('app:reiniciar', async () => {
  try {
    app.relaunch();
    app.exit(0);
  } catch (e) {
    return ipcFailure(e);
  }
});

// ============================================================================
// CANAIS IPC: ATUALIZAÇÕES ONLINE VIA GITHUB RELEASES
// ============================================================================
handleIpc('update:check', async (event, opcoes) => {
  try {
    return await updateService.checkForUpdates(opcoes);
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('update:download', async (event, asset) => {
  try {
    const onProgress = (progresso) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('update:download-progress', progresso);
      }
    };
    return await updateService.downloadUpdate(asset, onProgress);
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('update:apply', async (event, caminho, token) => {
  try {
    let userId = null;
    if (token) {
      try {
        const user = getUserFromToken(token);
        if (user) userId = user.id;
      } catch (e) { }
    }
    const resolvedPath = path.resolve(String(caminho || ''));
    const resolvedDownloadsDir = path.resolve(updateService.downloadsDir);
    if (!resolvedPath.startsWith(resolvedDownloadsDir + path.sep)) {
      requireGerenciador(token);
    }
    return await updateService.applyDownloadedUpdate(resolvedPath, userId);
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('update:get-config', async () => {
  try {
    return { sucesso: true, config: updateService.getPublicConfig() };
  } catch (error) {
    return ipcFailure(error);
  }
});

handleIpc('update:save-config', async (event, novaConfig, token) => {
  try {
    requireGerenciador(token);
    updateService.saveConfig(novaConfig);
    return { sucesso: true, config: updateService.getPublicConfig() };
  } catch (error) {
    return ipcFailure(error);
  }
});




