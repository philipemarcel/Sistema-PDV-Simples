import { getDatabase } from '../config/database.js';

export class PromotionService {
  constructor(db = null) {
    this._customDb = db;
  }

  get db() {
    return this._customDb || getDatabase();
  }

  _resolveAlvoNome(promo) {
    if (promo.tipo_alvo === 'CATEGORIA') {
      const c = this.db.prepare('SELECT nome FROM categorias WHERE id = ?').get(promo.alvo_id);
      return c ? c.nome : `Categoria #${promo.alvo_id}`;
    }
    if (promo.tipo_alvo === 'PRODUTO') {
      const ids = String(promo.alvo_id).split(',').map(s => s.trim()).filter(Boolean);
      if (ids.length === 0) return 'Nenhum produto';
      if (ids.length === 1) {
        const p = this.db.prepare('SELECT nome FROM produtos WHERE id = ?').get(ids[0]);
        return p ? p.nome : `Produto #${ids[0]}`;
      }
      const placeholders = ids.map(() => '?').join(',');
      const prods = this.db.prepare(`SELECT id, nome FROM produtos WHERE id IN (${placeholders})`).all(...ids);
      const names = prods.map(p => p.nome);
      if (names.length === 0) return `${ids.length} produtos`;
      if (names.length <= 2) return names.join(', ');
      return `${names.slice(0, 2).join(', ')} (+${names.length - 2} produtos)`;
    }
    return promo.alvo_id;
  }

  listPromotions() {
    const stmt = this.db.prepare(`
      SELECT 
        pr.id, pr.nome, pr.tipo_alvo, pr.alvo_id,
        pr.tipo_desconto, pr.valor_desconto, pr.data_inicio, pr.data_fim,
        pr.ativo, pr.criado_em
      FROM promocoes pr
      ORDER BY pr.id DESC
    `);
    const promos = stmt.all();
    return promos.map(p => ({
      ...p,
      alvo_nome: this._resolveAlvoNome(p)
    }));
  }

  createPromotion({ nome, tipo_alvo, alvo_id, tipo_desconto, valor_desconto, data_inicio = null, data_fim = null }) {
    if (!nome || !nome.trim()) throw new Error('O nome da promoção é obrigatório.');
    if (!['PRODUTO', 'CATEGORIA'].includes(tipo_alvo)) throw new Error('tipo_alvo deve ser "PRODUTO" ou "CATEGORIA".');
    
    const alvoIdStr = Array.isArray(alvo_id)
      ? alvo_id.map(s => String(s).trim()).filter(Boolean).join(',')
      : String(alvo_id || '').trim();
    if (!alvoIdStr) throw new Error('Identificador do produto ou categoria (alvo_id) é obrigatório.');

    if (!['PORCENTAGEM', 'VALOR_FIXO'].includes(tipo_desconto)) throw new Error('tipo_desconto deve ser "PORCENTAGEM" ou "VALOR_FIXO".');

    const valor = parseFloat(valor_desconto);
    if (isNaN(valor) || valor <= 0) throw new Error('O valor do desconto deve ser maior que zero.');

    if (tipo_desconto === 'PORCENTAGEM' && valor > 100) {
      throw new Error('Desconto percentual não pode exceder 100%.');
    }

    const stmt = this.db.prepare(`
      INSERT INTO promocoes (
        nome, tipo_alvo, alvo_id, tipo_desconto, valor_desconto, data_inicio, data_fim, ativo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1)
    `);

    const info = stmt.run(
      nome.trim(),
      tipo_alvo,
      alvoIdStr,
      tipo_desconto,
      valor,
      data_inicio || null,
      data_fim || null
    );

    return this.getPromotionById(info.lastInsertRowid);
  }

  getPromotionById(id) {
    const stmt = this.db.prepare(`
      SELECT 
        pr.id, pr.nome, pr.tipo_alvo, pr.alvo_id,
        pr.tipo_desconto, pr.valor_desconto, pr.data_inicio, pr.data_fim,
        pr.ativo, pr.criado_em
      FROM promocoes pr
      WHERE pr.id = ?
    `);
    const promo = stmt.get(id);
    if (!promo) throw new Error('Promoção não encontrada.');
    return {
      ...promo,
      alvo_nome: this._resolveAlvoNome(promo)
    };
  }

  updatePromotion({ id, nome, tipo_alvo, alvo_id, tipo_desconto, valor_desconto, data_inicio = null, data_fim = null, ativo = 1 }) {
    if (!id) throw new Error('O ID da promoção é obrigatório para atualização.');
    const promoExistente = this.db.prepare('SELECT id FROM promocoes WHERE id = ?').get(id);
    if (!promoExistente) throw new Error('Promoção não encontrada.');

    if (!nome || !nome.trim()) throw new Error('O nome da promoção é obrigatório.');
    if (!['PRODUTO', 'CATEGORIA'].includes(tipo_alvo)) throw new Error('tipo_alvo deve ser "PRODUTO" ou "CATEGORIA".');
    
    const alvoIdStr = Array.isArray(alvo_id)
      ? alvo_id.map(s => String(s).trim()).filter(Boolean).join(',')
      : String(alvo_id || '').trim();
    if (!alvoIdStr) throw new Error('Identificador do produto ou categoria (alvo_id) é obrigatório.');

    if (!['PORCENTAGEM', 'VALOR_FIXO'].includes(tipo_desconto)) throw new Error('tipo_desconto deve ser "PORCENTAGEM" ou "VALOR_FIXO".');

    const valor = parseFloat(valor_desconto);
    if (isNaN(valor) || valor <= 0) throw new Error('O valor do desconto deve ser maior que zero.');

    if (tipo_desconto === 'PORCENTAGEM' && valor > 100) {
      throw new Error('Desconto percentual não pode exceder 100%.');
    }

    const stmt = this.db.prepare(`
      UPDATE promocoes SET
        nome = ?,
        tipo_alvo = ?,
        alvo_id = ?,
        tipo_desconto = ?,
        valor_desconto = ?,
        data_inicio = ?,
        data_fim = ?,
        ativo = ?
      WHERE id = ?
    `);

    stmt.run(
      nome.trim(),
      tipo_alvo,
      alvoIdStr,
      tipo_desconto,
      valor,
      data_inicio || null,
      data_fim || null,
      ativo ? 1 : 0,
      id
    );

    return this.getPromotionById(id);
  }

  deletePromotion(id) {
    const promo = this.db.prepare('SELECT id, nome FROM promocoes WHERE id = ?').get(id);
    if (!promo) throw new Error('Promoção não encontrada.');
    this.db.prepare('DELETE FROM promocoes WHERE id = ?').run(id);
    return { mensagem: `Promoção "${promo.nome}" removida com sucesso.` };
  }

  /**
   * Retorna promoções atualmente ativas considerando vigência de datas
   */
  getActivePromotions() {
    const stmt = this.db.prepare(`
      SELECT * FROM promocoes
      WHERE ativo = 1
        AND (data_inicio IS NULL OR datetime(data_inicio) <= datetime('now', 'localtime'))
        AND (data_fim IS NULL OR datetime(data_fim) >= datetime('now', 'localtime'))
    `);
    return stmt.all();
  }

  /**
   * Calcula o melhor desconto promocional aplicável a um produto
   */
  calculateBestDiscount(produto_id, categoria_id, precoVenda) {
    const activePromos = this.getActivePromotions();
    let maxDiscount = 0;
    let appliedPromo = null;

    for (const promo of activePromos) {
      let matches = false;
      if (promo.tipo_alvo === 'PRODUTO') {
        const ids = String(promo.alvo_id).split(',').map(s => s.trim()).filter(Boolean);
        if (ids.includes(String(produto_id))) {
          matches = true;
        }
      } else if (promo.tipo_alvo === 'CATEGORIA' && String(promo.alvo_id) === String(categoria_id)) {
        matches = true;
      }

      if (matches) {
        let discount = 0;
        if (promo.tipo_desconto === 'PORCENTAGEM') {
          discount = (precoVenda * promo.valor_desconto) / 100;
        } else if (promo.tipo_desconto === 'VALOR_FIXO') {
          discount = Math.min(precoVenda, promo.valor_desconto);
        }

        if (discount > maxDiscount) {
          maxDiscount = discount;
          appliedPromo = promo;
        }
      }
    }

    return {
      desconto: parseFloat(maxDiscount.toFixed(2)),
      promocao: appliedPromo ? appliedPromo.nome : null
    };
  }
}
