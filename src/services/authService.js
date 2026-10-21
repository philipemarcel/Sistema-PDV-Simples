import {DiagnosticLogger, auditClassification} from './diagnosticLogger.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { getDatabase } from '../config/database.js';
import { ENV } from '../config/env.js';

export class AuthService {
  constructor(db = null) {
    this._customDb = db;
  }

  get db() {
    return this._customDb || getDatabase();
  }

  login(username, password) {
    if (!username || !password) {
      throw new Error('Usuário e senha são obrigatórios.');
    }

    // Busca usuário pelo username indexado
    const stmt = this.db.prepare(`
      SELECT id, nome, username, senha_hash, cargo, ativo
      FROM usuarios
      WHERE username = ?
    `);
    const user = stmt.get(username);

    if (!user || user.ativo !== 1) {
      throw new Error('Credenciais inválidas ou usuário inativo.');
    }

    const passwordMatch = bcrypt.compareSync(password, user.senha_hash);
    if (!passwordMatch) {
      throw new Error('Credenciais inválidas ou usuário inativo.');
    }

    // Gera o token JWT sem expor a senha
    const payload = {
      id: user.id,
      username: user.username,
      nome: user.nome,
      cargo: user.cargo
    };

    const token = jwt.sign(payload, ENV.JWT_SECRET, {
      expiresIn: ENV.JWT_EXPIRES_IN
    });

    return {
      token,
      usuario: {
        id: user.id,
        nome: user.nome,
        username: user.username,
        cargo: user.cargo
      }
    };
  }

  verifyToken(token) {
    if (!token) {
      throw new Error('Token não fornecido.');
    }
    try {
      return jwt.verify(token, ENV.JWT_SECRET);
    } catch (err) {
      throw new Error('Sessão expirada ou token inválido.');
    }
  }

  getUserById(id) {
    const stmt = this.db.prepare(`
      SELECT id, nome, username, cargo, ativo, criado_em
      FROM usuarios
      WHERE id = ?
    `);
    return stmt.get(id);
  }

  verifyAdminPassword(adminId, currentPassword) {
    if (!currentPassword) {
      throw new Error('A senha atual do administrador é obrigatória.');
    }

    const stmt = this.db.prepare(`
      SELECT id, nome, cargo, senha_hash, ativo
      FROM usuarios
      WHERE id = ?
    `);
    const admin = stmt.get(adminId);

    if (!admin || admin.cargo !== 'ADMIN' || admin.ativo !== 1) {
      throw new Error('Acesso negado: apenas administradores ativos podem validar ações sensíveis.');
    }

    const isMatch = bcrypt.compareSync(currentPassword, admin.senha_hash);
    if (!isMatch) {
      // Registra tentativa com falha na auditoria
      this.logAudit(adminId, 'VALIDACAO_SENHA_ADMIN_FALHA', 'Tentativa de confirmação de senha do admin falhou.');
      return false;
    }

    this.logAudit(adminId, 'VALIDACAO_SENHA_ADMIN_SUCESSO', 'Confirmação de senha do admin autorizada com sucesso.');
    return true;
  }

  logAudit(usuarioId, acao, detalhes = null, ip = null) {
    this._diagnostics ||= new DiagnosticLogger({getDatabase:()=>this.db});
    return this._diagnostics.logEvent({...auditClassification(acao),usuarioId,acao,ip,
      mensagem:typeof detalhes==='string'?detalhes:null,
      contexto:detalhes && typeof detalhes==='object'?detalhes:null});
  }
}
