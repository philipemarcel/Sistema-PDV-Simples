import test from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { getDatabase, closeDatabase } from '../src/config/database.js';
import { BackupService } from '../src/services/backupService.js';

test('BackupService: Geração e Restauração de Cópia de Segurança', async (t) => {
  const tempDir = path.join(os.tmpdir(), `test_backup_suite_${Date.now()}`);
  fs.mkdirSync(tempDir, { recursive: true });

  const dbPath = path.join(tempDir, 'pdv.db');
  const uploadsDir = path.join(tempDir, 'uploads', 'produtos');
  fs.mkdirSync(uploadsDir, { recursive: true });

  closeDatabase();
  process.env.DB_PATH = dbPath;
  process.env.UPLOAD_DIR = path.join(tempDir, 'uploads');

  const db = getDatabase();

  // Inserir registros
  db.prepare("INSERT OR REPLACE INTO categorias (id, nome) VALUES (888, 'Categoria Unit Test')").run();
  db.prepare(`
    INSERT OR REPLACE INTO produtos (id, nome, categoria_id, quantidade_estoque, preco_custo, preco_venda, imagem_path)
    VALUES ('UT-01', 'Vestido Teste Unitario', 888, 10, 20.0, 50.0, 'media://uploads/produtos/foto.webp')
  `).run();

  fs.writeFileSync(path.join(uploadsDir, 'foto.webp'), Buffer.from('IMAGEM_DE_TESTE'));

  const backupService = new BackupService();
  const backupFile = path.join(tempDir, 'copia.pdvbackup');

  await t.test('Deve gerar arquivo de backup com manifesto e estatísticas', async () => {
    const res = await backupService.generateBackup(backupFile);
    assert.strictEqual(res.sucesso, true);
    assert.strictEqual(fs.existsSync(backupFile), true);
    assert(res.tamanho > 0);
    assert.strictEqual(res.manifesto.stats.produtos >= 1, true);
    assert.strictEqual(res.manifesto.stats.categorias >= 1, true);
    assert.strictEqual(res.manifesto.stats.imagens >= 1, true);
  });

  await t.test('Deve restaurar os dados sobrescrevendo alterações posteriores', async () => {
    // Modificar o banco atual
    db.prepare("INSERT INTO produtos (id, nome, categoria_id, quantidade_estoque, preco_custo, preco_venda) VALUES ('UT-TEMP', 'Produto Temporario', 888, 1, 5.0, 10.0)").run();
    db.prepare("DELETE FROM produtos WHERE id = 'UT-01'").run();

    // Executar restauração
    const res = await backupService.restoreBackup(backupFile);
    assert.strictEqual(res.sucesso, true);

    const reloadedDb = getDatabase();
    const prodOriginal = reloadedDb.prepare("SELECT * FROM produtos WHERE id = 'UT-01'").get();
    assert.strictEqual(prodOriginal.nome, 'Vestido Teste Unitario');
    assert.strictEqual(prodOriginal.quantidade_estoque, 10);

    const prodTemp = reloadedDb.prepare("SELECT * FROM produtos WHERE id = 'UT-TEMP'").get();
    assert.strictEqual(prodTemp, undefined);

    assert.strictEqual(fs.existsSync(path.join(uploadsDir, 'foto.webp')), true);
  });

  await t.test('Deve rejeitar arquivos inexistentes ou corrompidos', async () => {
    await assert.rejects(async () => {
      await backupService.restoreBackup(path.join(tempDir, 'inexistente.pdvbackup'));
    });

    const corruptFile = path.join(tempDir, 'corrupt.pdvbackup');
    fs.writeFileSync(corruptFile, 'INVALID_DATA');
    await assert.rejects(async () => {
      await backupService.restoreBackup(corruptFile);
    });
  });

  closeDatabase();
  try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (e) {}
});
