import { getDatabase } from '../config/database.js';

let inMemoryCategoryCache = new WeakMap();
let cacheStats = { hits: 0, misses: 0 };

export class CategoryService {
  constructor(db = null) {
    this._customDb = db;
  }

  get db() {
    return this._customDb || getDatabase();
  }

  /**
   * Retorna estatísticas de cache para fins de teste e telemetria
   */
  static getCacheStats() {
    return { ...cacheStats };
  }

  /**
   * Limpa o cache explicitamente (útil para testes)
   */
  static clearCache() {
    inMemoryCategoryCache = new WeakMap();
    cacheStats = { hits: 0, misses: 0 };
  }

  /**
   * Lista categorias ativas usando Cache em Memória
   */
  listCategories(activeOnly = true) {
    // Se estiver em cache, retorna diretamente da memória
    const cached = inMemoryCategoryCache.get(this.db);
    if (cached && activeOnly) {
      cacheStats.hits++;
      return cached.map(category => ({ ...category }));
    }

    cacheStats.misses++;
    const sql = activeOnly
      ? 'SELECT id, nome, descricao, ativo, criado_em, atualizado_em FROM categorias WHERE ativo = 1 ORDER BY nome ASC'
      : 'SELECT id, nome, descricao, ativo, criado_em, atualizado_em FROM categorias ORDER BY nome ASC';

    const categories = this.db.prepare(sql).all();

    if (activeOnly) {
      inMemoryCategoryCache.set(this.db, categories.map(category => ({ ...category })));
    }

    return categories;
  }

  getCategoryById(id) {
    const stmt = this.db.prepare('SELECT id, nome, descricao, ativo, criado_em FROM categorias WHERE id = ?');
    return stmt.get(id);
  }

  createCategory({ nome, descricao }) {
    if (!nome || !nome.trim()) {
      throw new Error('O nome da categoria é obrigatório.');
    }

    const cleanNome = nome.trim();

    try {
      const stmt = this.db.prepare(`
        INSERT INTO categorias (nome, descricao, ativo)
        VALUES (?, ?, 1)
      `);
      const info = stmt.run(cleanNome, descricao ? descricao.trim() : null);

      // Invalida o cache em memória após alteração
      inMemoryCategoryCache.delete(this.db);

      return {
        id: info.lastInsertRowid,
        nome: cleanNome,
        descricao: descricao ? descricao.trim() : null,
        ativo: 1
      };
    } catch (err) {
      if (err.message.includes('UNIQUE constraint failed: categorias.nome')) {
        throw new Error(`Já existe uma categoria cadastrada com o nome "${cleanNome}".`);
      }
      throw err;
    }
  }

  updateCategory(id, { nome, descricao, ativo }) {
    const category = this.getCategoryById(id);
    if (!category) {
      throw new Error('Categoria não encontrada.');
    }

    const newNome = nome !== undefined ? nome.trim() : category.nome;
    const newDesc = descricao !== undefined ? (descricao ? descricao.trim() : null) : category.descricao;
    const newAtivo = ativo !== undefined ? (ativo ? 1 : 0) : category.ativo;

    if (!newNome) {
      throw new Error('O nome da categoria não pode ser vazio.');
    }

    try {
      this.db.prepare(`
        UPDATE categorias
        SET nome = ?, descricao = ?, ativo = ?, atualizado_em = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(newNome, newDesc, newAtivo, id);

      // Invalida o cache em memória
      inMemoryCategoryCache.delete(this.db);

      return { id, nome: newNome, descricao: newDesc, ativo: newAtivo };
    } catch (err) {
      if (err.message.includes('UNIQUE constraint failed: categorias.nome')) {
        throw new Error(`Já existe uma categoria com o nome "${newNome}".`);
      }
      throw err;
    }
  }

  deleteCategory(id) {
    const category = this.getCategoryById(id);
    if (!category) {
      throw new Error('Categoria não encontrada.');
    }

    // Verifica se existem produtos vinculados a esta categoria
    const prodCount = this.db.prepare('SELECT COUNT(*) as count FROM produtos WHERE categoria_id = ?').get(id);
    if (prodCount && prodCount.count > 0) {
      throw new Error(`Não é possível excluir a categoria "${category.nome}" pois existem ${prodCount.count} produto(s) vinculado(s) a ela.`);
    }

    this.db.prepare('DELETE FROM categorias WHERE id = ?').run(id);

    // Invalida o cache em memória
    inMemoryCategoryCache.delete(this.db);

    return { mensagem: `Categoria "${category.nome}" excluída com sucesso.` };
  }
}
