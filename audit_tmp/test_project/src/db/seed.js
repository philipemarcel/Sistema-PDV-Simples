import bcrypt from 'bcryptjs';
import { getDatabase } from '../config/database.js';

export function seedUsers(db = null) {
  const database = db || getDatabase();

  const checkStmt = database.prepare('SELECT COUNT(*) as count FROM usuarios');
  const { count } = checkStmt.get();

  if (count === 0) {
    const saltRounds = 10;
    const adminPasswordHash = bcrypt.hashSync('admin123', saltRounds);
    const caixaPasswordHash = bcrypt.hashSync('caixa123', saltRounds);

    const insertStmt = database.prepare(`
      INSERT INTO usuarios (nome, username, senha_hash, cargo, ativo)
      VALUES (?, ?, ?, ?, ?)
    `);

    database.transaction(() => {
      insertStmt.run('Administrador do Sistema', 'admin', adminPasswordHash, 'ADMIN', 1);
      insertStmt.run('Operador de Caixa Padrão', 'caixa1', caixaPasswordHash, 'CAIXA', 1);
    })();

    console.log('[SEED] Usuários padrão criados: admin e caixa1');
  }
}

// Execução direta se chamado via CLI
if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  seedUsers();
  console.log('[SEED] Concluído com sucesso.');
}
