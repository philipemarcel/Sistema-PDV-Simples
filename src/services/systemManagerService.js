import {DiagnosticLogger, sanitizeDiagnostic, auditClassification, diagnosticDirectory} from './diagnosticLogger.js';
import { getAppVersion } from '../config/version.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import fs from 'fs';
import path from 'path';
import { getDatabase } from '../config/database.js';
import { ENV } from '../config/env.js';
import { normalizeSearchText, ensureSqliteNormText } from '../utils/search.js';

export const DEFAULT_MASTER_CREDENTIALS = {
  username: 'gerenciador',
  senha_padrao: 'master2026',
  nome: 'Gerenciador do Sistema'
};

export const DEFAULT_LICENSE_INFO = {
  chave: 'PDV-PRO-2026-X89F-7K2M-991A',
  status: 'ATIVA',
  tipo: 'Profissional Vitalícia',
  titular: 'Phystems Sistemas Personalizados',
  documento: '00.000.000/0001-00',
  ativada_em: '2026-01-01T00:00:00.000Z',
  valida_ate: 'Vitalícia',
  hardware_id: 'HW-PDV-9842-A1',
  modulos: ['PDV_OFFLINE', 'ESTOQUE', 'CREDIARIO', 'RELATORIOS_AVANCADOS', 'BACKUP_AUTOMATICO', 'CUSTOMIZACAO_TOTAL']
};

export const DEFAULT_BACKUP_ROUTINE = {
  intervalo_horas: 3,
  horario_diario: '22:00',
  backup_ao_fechar: 1,
  max_arquivos_retencao: 30
};

export class SystemManagerService {
  constructor(db = null) {
    this._customDb = db;
    this._diagnostics = new DiagnosticLogger({getDatabase:()=>this.db});
    this.ensureDefaultsInitialized();
  }

  get db() {
    return this._customDb || getDatabase();
  }

  /**
   * Garante que as credenciais do Gerenciador, Licença e Rotinas de Backup existam na tabela configuracoes
   */
  ensureDefaultsInitialized() {
    try {
      // 1. Credenciais Master
      const stmtCreds = this.db.prepare(`SELECT valor FROM configuracoes WHERE chave = 'master_credentials'`);
      const rowCreds = stmtCreds.get();
      if (!rowCreds) {
        const hash = bcrypt.hashSync(DEFAULT_MASTER_CREDENTIALS.senha_padrao, 10);
        const creds = {
          username: DEFAULT_MASTER_CREDENTIALS.username,
          senha_hash: hash,
          nome: DEFAULT_MASTER_CREDENTIALS.nome,
          criado_em: new Date().toISOString()
        };
        this.db.prepare(`
          INSERT INTO configuracoes (chave, valor, atualizado_em)
          VALUES ('master_credentials', ?, CURRENT_TIMESTAMP)
        `).run(JSON.stringify(creds));
      }

      // 2. Licença do Sistema
      const stmtLic = this.db.prepare(`SELECT valor FROM configuracoes WHERE chave = 'licenca_sistema'`);
      const rowLic = stmtLic.get();
      if (!rowLic) {
        this.db.prepare(`
          INSERT INTO configuracoes (chave, valor, atualizado_em)
          VALUES ('licenca_sistema', ?, CURRENT_TIMESTAMP)
        `).run(JSON.stringify(DEFAULT_LICENSE_INFO));
      }

      // 3. Rotina de Backup
      const stmtBkp = this.db.prepare(`SELECT valor FROM configuracoes WHERE chave = 'config_backup_rotina'`);
      const rowBkp = stmtBkp.get();
      if (!rowBkp) {
        this.db.prepare(`
          INSERT INTO configuracoes (chave, valor, atualizado_em)
          VALUES ('config_backup_rotina', ?, CURRENT_TIMESTAMP)
        `).run(JSON.stringify(DEFAULT_BACKUP_ROUTINE));
      }
    } catch (err) {
      this.logEvent({nivel:'CRITICO',modulo:'SISTEMA',acao:'FALHA_INICIALIZAR_GERENCIADOR',erro:err});
    }
  }

  /**
   * Autenticação exclusiva para o Gerenciador de Sistema (Nível Master acima de ADMIN)
   */
  login(username, password) {
    if (!username || !password) {
      throw new Error('Usuário/Chave e senha mestre são obrigatórios.');
    }

    const row = this.db.prepare(`SELECT valor FROM configuracoes WHERE chave = 'master_credentials'`).get();
    if (!row || !row.valor) {
      throw new Error('Credenciais mestre do sistema não inicializadas.');
    }

    const creds = JSON.parse(row.valor);
    const userClean = username.trim().toLowerCase();

    if (userClean !== creds.username.toLowerCase()) {
      this.logAudit(null, 'LOGIN_GERENCIADOR_FALHA', `Tentativa de login com usuário desconhecido: ${username}`);
      throw new Error('Credenciais de Gerenciador de Sistema inválidas.');
    }

    const isMatch = bcrypt.compareSync(password, creds.senha_hash);
    if (!isMatch) {
      this.logAudit(null, 'LOGIN_GERENCIADOR_FALHA', 'Senha mestre incorreta fornecida.');
      throw new Error('Credenciais de Gerenciador de Sistema inválidas.');
    }

    const payload = {
      id: 0,
      username: creds.username,
      nome: creds.nome || 'Gerenciador do Sistema',
      cargo: 'GERENCIADOR',
      nivel_acesso: 'MASTER'
    };

    const token = jwt.sign(payload, ENV.JWT_SECRET, {
      expiresIn: ENV.JWT_EXPIRES_IN
    });

    this.logAudit(null, 'LOGIN_GERENCIADOR_SUCESSO', 'Acesso de Gerenciador de Sistema (Master) autorizado com sucesso.');

    return {
      token,
      usuario: payload
    };
  }

  /**
   * Atualiza a senha mestre do Gerenciador de Sistema
   */
  updateMasterPassword(currentPassword, newPassword, newUsername = null) {
    if (!currentPassword || !newPassword) {
      throw new Error('Senha atual e nova senha são obrigatórias.');
    }
    if (newPassword.length < 6) {
      throw new Error('A nova senha mestre deve ter pelo menos 6 caracteres.');
    }

    const row = this.db.prepare(`SELECT valor FROM configuracoes WHERE chave = 'master_credentials'`).get();
    if (!row) throw new Error('Credenciais não localizadas.');

    const creds = JSON.parse(row.valor);
    const isMatch = bcrypt.compareSync(currentPassword, creds.senha_hash);
    if (!isMatch) {
      throw new Error('A senha mestre atual está incorreta.');
    }

    const newHash = bcrypt.hashSync(newPassword, 10);
    creds.senha_hash = newHash;
    if (newUsername && newUsername.trim()) {
      creds.username = newUsername.trim().toLowerCase();
    }
    creds.atualizado_em = new Date().toISOString();

    this.db.prepare(`
      UPDATE configuracoes SET valor = ?, atualizado_em = CURRENT_TIMESTAMP WHERE chave = 'master_credentials'
    `).run(JSON.stringify(creds));

    this.logAudit(null, 'ALTERACAO_SENHA_MESTRE', 'Senha mestre do Gerenciador de Sistema alterada com sucesso.');

    return { sucesso: true, mensagem: 'Credenciais mestre atualizadas com sucesso.' };
  }

  /**
   * Consulta os dados de licenciamento do software
   */
  getLicenseInfo() {
    const row = this.db.prepare(`SELECT valor FROM configuracoes WHERE chave = 'licenca_sistema'`).get();
    if (!row) return { ...DEFAULT_LICENSE_INFO };
    try {
      return { ...DEFAULT_LICENSE_INFO, ...JSON.parse(row.valor) };
    } catch {
      return { ...DEFAULT_LICENSE_INFO };
    }
  }

  /**
   * Ativa uma nova chave de licença no sistema
   */
  activateLicense(chave, titular = null, documento = null) {
    if (!chave || typeof chave !== 'string') {
      throw new Error('Chave de licença inválida.');
    }

    const cleanKey = chave.trim().toUpperCase();
    if (cleanKey.length < 12) {
      throw new Error('Chave de licença em formato inválido. Exemplo: PDV-PRO-2026-XXXX-XXXX');
    }

    const current = this.getLicenseInfo();
    const updated = {
      ...current,
      chave: cleanKey,
      status: 'ATIVA',
      titular: (titular || current.titular || 'Empresa Licenciada').trim(),
      documento: (documento || current.documento || '').trim(),
      ativada_em: new Date().toISOString()
    };

    this.db.prepare(`
      INSERT INTO configuracoes (chave, valor, atualizado_em)
      VALUES ('licenca_sistema', ?, CURRENT_TIMESTAMP)
      ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = CURRENT_TIMESTAMP
    `).run(JSON.stringify(updated));

    this.logAudit(null, 'LICENCA_ATIVADA', `Nova chave de licença ativada: ${cleanKey} para ${updated.titular}`);

    return updated;
  }

  /**
   * Consulta a configuração da rotina de backups automáticos
   */
  getBackupRoutineConfig() {
    const row = this.db.prepare(`SELECT valor FROM configuracoes WHERE chave = 'config_backup_rotina'`).get();
    if (!row) return { ...DEFAULT_BACKUP_ROUTINE };
    try {
      return { ...DEFAULT_BACKUP_ROUTINE, ...JSON.parse(row.valor) };
    } catch {
      return { ...DEFAULT_BACKUP_ROUTINE };
    }
  }

  /**
   * Salva configurações dos horários e rotinas de backup
   */
  saveBackupRoutineConfig(cfg) {
    if (!cfg || typeof cfg !== 'object') {
      throw new Error('Configuração de rotina inválida.');
    }

    const current = this.getBackupRoutineConfig();
    const updated = {
      intervalo_horas: cfg.intervalo_horas === undefined ? current.intervalo_horas : Number(cfg.intervalo_horas),
      horario_diario: cfg.horario_diario || current.horario_diario || '22:00',
      backup_ao_fechar: cfg.backup_ao_fechar !== undefined ? (cfg.backup_ao_fechar ? 1 : 0) : current.backup_ao_fechar,
      max_arquivos_retencao: cfg.max_arquivos_retencao === undefined ? current.max_arquivos_retencao : Number(cfg.max_arquivos_retencao)
    };

    if (!Number.isInteger(updated.intervalo_horas) || updated.intervalo_horas < 1 || updated.intervalo_horas > 168 || !Number.isInteger(updated.max_arquivos_retencao) || updated.max_arquivos_retencao < 1 || updated.max_arquivos_retencao > 1000 || !/^([01]\d|2[0-3]):[0-5]\d$/.test(updated.horario_diario)) throw new Error('Intervalo, horário diário ou retenção de backup inválidos.');

    this.db.prepare(`
      INSERT INTO configuracoes (chave, valor, atualizado_em)
      VALUES ('config_backup_rotina', ?, CURRENT_TIMESTAMP)
      ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = CURRENT_TIMESTAMP
    `).run(JSON.stringify(updated));

    this.logAudit(null, 'ROTINA_BACKUP_ATUALIZADA', `Intervalo: ${updated.intervalo_horas}h, Diário: ${updated.horario_diario}, Retenção: ${updated.max_arquivos_retencao}`);

    return updated;
  }

  _sanitizeContext(obj) { return sanitizeDiagnostic(obj); }

  logEvent(input) { return this._diagnostics.logEvent(input); }

  /**
   * Obtém logs do sistema (auditoria de segurança, operações sensíveis e erros)
   */
  getSystemLogs(options = {}) {
    const limit = Math.min(200, Math.max(10, Math.trunc(Number(options.limit)) || 100));
    const offset = Math.max(0, Math.trunc(Number(options.offset)) || 0);
    const tipo = options.tipo || 'TODOS';
    const rawBusca = options.busca ? options.busca.trim() : '';
    const busca = rawBusca ? `%${normalizeSearchText(rawBusca)}%` : null;

    let query = `
      SELECT a.id, a.usuario_id, a.nivel, a.modulo, a.acao, a.detalhes, a.ip, a.criado_em,
             u.nome AS usuario_nome, u.username AS usuario_username, u.cargo AS usuario_cargo
      FROM auditoria_logs a
      LEFT JOIN usuarios u ON a.usuario_id = u.id
      WHERE 1=1
    `;
    const params = [];

    if (tipo === 'ERROS') {
      query += ` AND (a.nivel IN ('ERRO', 'CRITICO') OR (a.nivel = 'INFO' AND (a.acao LIKE '%ERRO%' OR a.acao LIKE '%FALHA%')))`;
    } else if (tipo === 'AVISOS') {
      query += ` AND a.nivel = 'AVISO'`;
    } else if (tipo === 'SEGURANCA') {
      query += ` AND (a.modulo IN ('AUTH', 'SEGURANCA') OR a.acao LIKE '%LOGIN%' OR a.acao LIKE '%SENHA%' OR a.acao LIKE '%MESTRE%' OR a.acao LIKE '%USUARIO%')`;
    } else if (tipo === 'PDV') {
      query += ` AND a.modulo = 'PDV'`;
    } else if (tipo === 'ESTOQUE') {
      query += ` AND a.modulo = 'ESTOQUE'`;
    } else if (tipo === 'CREDIARIO') {
      query += ` AND a.modulo = 'CREDIARIO'`;
    } else if (tipo === 'BACKUP') {
      query += ` AND (a.modulo = 'BACKUP' OR a.acao LIKE '%BACKUP%')`;
    } else if (tipo === 'SISTEMA') {
      query += ` AND (a.modulo IN ('SISTEMA', 'LICENCA', 'CUSTOMIZACAO'))`;
    }

    if (busca) {
      ensureSqliteNormText(this.db);
      query += ` AND (NORM_TEXT(a.acao) LIKE ? OR NORM_TEXT(a.detalhes) LIKE ? OR NORM_TEXT(a.modulo) LIKE ? OR NORM_TEXT(u.nome) LIKE ? OR NORM_TEXT(u.username) LIKE ?)`;
      params.push(busca, busca, busca, busca, busca);
    }

    const totalFiltrado = this.db.prepare(`SELECT COUNT(*) AS total FROM (${query})`).get(...params).total;
    query += ` ORDER BY a.id DESC LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const rawLogs = this.db.prepare(query).all(...params);

    // Formata cada log estruturando detalhes se for JSON
    const logs = rawLogs.map(l => {
      let parsed = null;
      if (l.detalhes && typeof l.detalhes === 'string') {
        const trimmed = l.detalhes.trim();
        if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
          try {
            parsed = JSON.parse(trimmed);
          } catch (e) {}
        }
      }

      return {
        ...l,
        nivel: l.nivel === 'INFO' && /ERRO|FALHA/.test(l.acao) ? 'ERRO' : l.nivel || parsed?.nivel || 'INFO',
        modulo: l.modulo === 'SISTEMA' && !parsed ? auditClassification(l.acao).modulo : l.modulo || parsed?.modulo || 'SISTEMA',
        mensagem: parsed?.mensagem || (typeof l.detalhes === 'string' ? l.detalhes : l.acao),
        detalhesObj: parsed,
        hasDetails: Boolean(parsed && (parsed.erro || parsed.contexto || parsed.stack)),
        hasStack: Boolean(parsed?.erro?.stack || parsed?.stack),
        ocorrencias: parsed?.ocorrencias || 1,
        hasError: Boolean(parsed?.erro || ['ERRO','CRITICO'].includes(l.nivel) || /ERRO|FALHA/.test(l.acao))
      };
    });

    // Contagem de erros nas últimas 24 horas
    const countErrosRow = this.db.prepare(`
      SELECT COUNT(*) as total_erros
      FROM auditoria_logs
      WHERE (nivel IN ('ERRO', 'CRITICO') OR (nivel = 'INFO' AND (acao LIKE '%ERRO%' OR acao LIKE '%FALHA%')))
        AND datetime(criado_em) >= datetime('now', '-24 hours')
    `).get();

    // Contagem de avisos nas últimas 24 horas
    const countAvisosRow = this.db.prepare(`
      SELECT COUNT(*) as total_avisos
      FROM auditoria_logs
      WHERE nivel = 'AVISO'
        AND datetime(criado_em) >= datetime('now', '-24 hours')
    `).get();

    const countTotalRow = this.db.prepare(`SELECT COUNT(*) as total FROM auditoria_logs`).get();

    return {
      logs,
      total: countTotalRow?.total || 0,
      totalFiltrado, limit, offset,
      arquivoAlternativo: fs.existsSync(path.join(diagnosticDirectory(),'diagnostico.jsonl')) ? path.join(diagnosticDirectory(),'diagnostico.jsonl') : null,
      erros24h: countErrosRow?.total_erros || 0,
      avisos24h: countAvisosRow?.total_avisos || 0
    };
  }

  /**
   * Limpa logs antigos para manter a performance do banco
   */
  clearOldLogs(diasRetencao = 30) {
    const dias = Math.max(7, Number(diasRetencao) || 30);
    const info = this.db.prepare(`
      DELETE FROM auditoria_logs
      WHERE datetime(criado_em) < datetime('now', '-' || ? || ' days')
    `).run(dias);

    this.logAudit(null, 'LIMPEZA_LOGS', `Removidos ${info.changes} logs com mais de ${dias} dias.`);
    return { sucesso: true, registrosRemovidos: info.changes };
  }

  /**
   * Obtém informações e métricas gerais da máquina, hardware e banco de dados
   */
  getSystemDiagnostics() {
    try {
      const dbPath = path.resolve(ENV.DB_PATH || './pdv.db');
      let dbSizeMb = 0;
      if (fs.existsSync(dbPath)) {
        const stats = fs.statSync(dbPath);
        dbSizeMb = (stats.size / (1024 * 1024)).toFixed(2);
      }

      const countVendas = this.db.prepare(`SELECT COUNT(*) as c FROM vendas`).get()?.c || 0;
      const countProdutos = this.db.prepare(`SELECT COUNT(*) as c FROM produtos`).get()?.c || 0;
      const countClientes = this.db.prepare(`SELECT COUNT(*) as c FROM clientes`).get()?.c || 0;
      const countUsuarios = this.db.prepare(`SELECT COUNT(*) as c FROM usuarios`).get()?.c || 0;

      const integrity = this.db.prepare(`PRAGMA integrity_check`).get()?.integrity_check || 'ok';

      return {
        dbPath,
        dbSizeMb,
        integrityCheck: integrity,
        contadores: {
          vendas: countVendas,
          produtos: countProdutos,
          clientes: countClientes,
          operadores: countUsuarios
        },
        ambiente: {
          nodeVersion: process.version,
          platform: process.platform,
          arch: process.arch,
          pid: process.pid,
          appVersion: getAppVersion()
        }
      };
    } catch (err) {
      this.logEvent({nivel:'ERRO',modulo:'SISTEMA',acao:'FALHA_DIAGNOSTICO',erro:err});
      return { erro: err.message };
    }
  }

  /**
   * Registra log de auditoria / erro (wrapper de compatibilidade para logEvent)
   */
  logAudit(usuarioId, acao, detalhes = null, ip = null) {
    return this.logEvent({...auditClassification(acao), acao, usuarioId, ip,
      mensagem: typeof detalhes === 'string' ? detalhes : null,
      contexto: detalhes && typeof detalhes === 'object' ? detalhes : null});
  }
}
