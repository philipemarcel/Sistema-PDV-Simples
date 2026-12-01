import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { syncBundledUpdateAuthFromEnv } from '../src/config/bundledUpdateAuth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

export function createCleanDatabase(targetPath) {
  const targetDir = path.dirname(targetPath);
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  // Remove o arquivo de destino se já existir
  if (fs.existsSync(targetPath)) {
    try {
      fs.unlinkSync(targetPath);
    } catch (e) {
      console.warn(`[CLEAN DB] Aviso ao remover arquivo anterior: ${e.message}`);
    }
  }

  const db = new Database(targetPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('synchronous = NORMAL');

  // 1. Aplica o Schema SQL mestre
  const schemaPath = path.join(root, 'src', 'db', 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
  db.exec(schemaSql);

  // 2. Limpeza integral de todas as tabelas transacionais e cadastrais
  db.exec(`
    DELETE FROM devolucoes;
    DELETE FROM itens_venda;
    DELETE FROM venda_pagamentos;
    DELETE FROM parcelas_credito;
    DELETE FROM vendas;
    DELETE FROM movimentacoes_estoque;
    DELETE FROM produtos;
    DELETE FROM categorias;
    DELETE FROM promocoes;
    DELETE FROM clientes;
    DELETE FROM auditoria_logs;
    DELETE FROM usuarios;
  `);

  // Reseta sequências auto-increment do SQLite
  const seqTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='sqlite_sequence'").get();
  if (seqTable) {
    db.exec("DELETE FROM sqlite_sequence;");
  }

  // 3. Cadastra estritamente o único usuário: admin com senha admin123
  const saltRounds = 10;
  const adminPasswordHash = bcrypt.hashSync('admin123', saltRounds);

  const insertUser = db.prepare(`
    INSERT INTO usuarios (id, nome, username, senha_hash, cargo, ativo)
    VALUES (1, ?, ?, ?, ?, 1)
  `);
  insertUser.run('Administrador do Sistema', 'admin', adminPasswordHash, 'ADMIN');

  // 4. Otimização e compactação
  db.pragma('vacuum');

  // 5. Validação das contagens finais
  const counts = {};
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
  for (const t of tables) {
    counts[t.name] = db.prepare(`SELECT COUNT(*) as cnt FROM ${t.name}`).get().cnt;
  }
  const users = db.prepare('SELECT id, username, cargo, ativo FROM usuarios').all();

  db.close();

  console.log(`[CLEAN DB] Snapshot limpo gerado com sucesso em: ${targetPath}`);
  console.log(`[CLEAN DB] Contagens das tabelas:`, JSON.stringify(counts, null, 2));
  console.log(`[CLEAN DB] Usuários cadastrados:`, JSON.stringify(users));

  if (counts.usuarios !== 1 || users[0].username !== 'admin') {
    throw new Error('Falha na validação: usuário admin não configurado corretamente!');
  }
  if (counts.produtos > 0 || counts.vendas > 0) {
    throw new Error('Falha na validação: banco contém produtos ou vendas residuais!');
  }
}

// Execução via CLI se invocado diretamente
const isDirectCall = process.argv[1] && (
  process.argv[1].endsWith('generate_clean_db.js') ||
  process.argv[1].includes('generate_clean_db')
);

if (isDirectCall) {
  if (!process.env.PDV_TEST_ROOT && process.env.NODE_ENV !== 'test') {
    const authSync = syncBundledUpdateAuthFromEnv(root);
    if (authSync.configured) {
      console.log(`[CLEAN DB] Autenticação somente leitura preparada (${authSync.repo}).`);
    } else {
      console.log('[CLEAN DB] Aviso: GITHUB_INSTALLER_TOKEN não definido no .env; instalador será gerado sem token embutido.');
    }
  }
  const target = process.argv[2] || path.join(root, 'dist', 'pdv_clean.db');
  createCleanDatabase(target);
}
