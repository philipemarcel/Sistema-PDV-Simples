import {randomUUID} from 'node:crypto';
export class SessionService {
  constructor(authService, systemManagerService) {
    this.auth = authService;
    this.manager = systemManagerService;
    this.end();
  }
  fingerprint(user) {
    if (user.cargo === 'GERENCIADOR') return this.manager.db.prepare("SELECT valor FROM configuracoes WHERE chave='master_credentials'").get()?.valor;
    return this.auth.db.prepare('SELECT senha_hash FROM usuarios WHERE id=?').get(user.id)?.senha_hash;
  }
  start(result) {
    this.sessionId = randomUUID();
    this.token = result.token;
    this.user = result.usuario;
    this.credentials = this.fingerprint(this.user);
  }
  end() { this.token = null; this.user = null; this.credentials = null; this.sessionId = null; }
  getUser(token) {
    if (!token || token !== this.token || !this.user) return null;
    try {
      this.auth.verifyToken(token);
      if (this.fingerprint(this.user) !== this.credentials) return null;
      if (this.user.cargo === 'GERENCIADOR') return { ...this.user };
      const current = this.auth.getUserById(this.user.id);
      if (!current || current.ativo !== 1 || current.username !== this.user.username) return null;
      return current;
    } catch { return null; }
  }
}
