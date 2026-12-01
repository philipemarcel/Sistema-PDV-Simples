import { getDatabase } from '../config/database.js';

export class PromotionService {
  constructor(db = null) {
    this._customDb = db;
  }

  get db() {
    return this._customDb || getDatabase();
  }

  _parsePromoDate(value, isEnd = false) {
    if (value === null || value === undefined) return null;
    const raw = String(value).trim();
    if (!raw) return null;

    const dateOnlyMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dateOnlyMatch) {
      const y = Number(dateOnlyMatch[1]);
      const m = Number(dateOnlyMatch[2]) - 1;
      const d = Number(dateOnlyMatch[3]);
      return isEnd
        ? new Date(y, m, d, 23, 59, 59, 999)
        : new Date(y, m, d, 0, 0, 0, 0);
    }

    const localDateTimeMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/);
    if (localDateTimeMatch) {
      const y = Number(localDateTimeMatch[1]);
      const m = Number(localDateTimeMatch[2]) - 1;
      const d = Number(localDateTimeMatch[3]);
      const hh = Number(localDateTimeMatch[4]);
      const mm = Number(localDateTimeMatch[5]);
      const ss = localDateTimeMatch[6] !== undefined ? Number(localDateTimeMatch[6]) : (isEnd ? 59 : 0);
      const ms = localDateTimeMatch[7] !== undefined ? Number(localDateTimeMatch[7].padEnd(3, '0')) : (isEnd ? 999 : 0);
      return new Date(y, m, d, hh, mm, ss, ms);
    }

    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  _splitIds(alvoId) {
    return String(alvoId ?? '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
  }

  _resolveAlvoNome(promo) {
    const tipoAlvo = String(promo.tipo_alvo || '').trim().toUpperCase();
    if (tipoAlvo === 'CATEGORIA') {
      const ids = this._splitIds(promo.alvo_id);
      if (ids.length === 0) return 'Nenhuma categoria';
      if (ids.length === 1) {
        const c = this.db.prepare('SELECT nome FROM categorias WHERE id = ?').get(ids[0]);
        return c ? c.nome : `Categoria #${ids[0]}`;
      }
      const placeholders = ids.map(() => '?').join(',');
      const cats = this.db.prepare(`SELECT id, nome FROM categorias WHERE id IN (${placeholders})`).all(...ids);
      const names = cats.map(c => c.nome);
      if (names.length === 0) return `${ids.length} categorias`;
      if (names.length <= 2) return names.join(', ');
      return `${names.slice(0, 2).join(', ')} (+${names.length - 2} categorias)`;
    }
    if (tipoAlvo === 'PRODUTO') {
      const ids = this._splitIds(promo.alvo_id);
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

  _validatePromotion({ nome, tipo_alvo, alvo_id, tipo_desconto, valor_desconto, data_inicio = null, data_fim = null }) {
    if (!nome || !nome.trim()) throw new Error('O nome da promoção é obrigatório.');
    const tipoAlvoNorm = String(tipo_alvo || '').trim().toUpperCase();
    if (!['PRODUTO', 'CATEGORIA'].includes(tipoAlvoNorm)) throw new Error('tipo_alvo deve ser "PRODUTO" ou "CATEGORIA".');
    
    const alvoIdStr = Array.isArray(alvo_id)
      ? alvo_id.map(s => String(s).trim()).filter(Boolean).join(',')
      : this._splitIds(alvo_id).join(',');
    if (!alvoIdStr) throw new Error('Identificador do produto ou categoria (alvo_id) é obrigatório.');

    if (!['PORCENTAGEM', 'VALOR_FIXO'].includes(tipo_desconto)) throw new Error('tipo_desconto deve ser "PORCENTAGEM" ou "VALOR_FIXO".');

    const valor = Number(valor_desconto);
    if (!Number.isFinite(valor) || valor <= 0) throw new Error('O valor do desconto deve ser maior que zero.');

    if (tipo_desconto === 'PORCENTAGEM' && valor > 100) {
      throw new Error('Desconto percentual não pode exceder 100%.');
    }

    const cleanInicio = data_inicio !== null && data_inicio !== undefined && String(data_inicio).trim() !== ''
      ? String(data_inicio).trim()
      : null;
    const cleanFim = data_fim !== null && data_fim !== undefined && String(data_fim).trim() !== ''
      ? String(data_fim).trim()
      : null;

    const startDate = cleanInicio ? this._parsePromoDate(cleanInicio, false) : null;
    const endDate = cleanFim ? this._parsePromoDate(cleanFim, true) : null;
    if (cleanInicio && !startDate) throw new Error('Data de início da promoção inválida.');
    if (cleanFim && !endDate) throw new Error('Data de término da promoção inválida.');
    if (startDate && endDate && startDate > endDate) {
      throw new Error('A data de término da promoção deve ser posterior à data de início.');
    }

    return { tipoAlvoNorm, alvoIdStr, valor, cleanInicio, cleanFim };
  }

  createPromotion({ nome, tipo_alvo, alvo_id, tipo_desconto, valor_desconto, data_inicio = null, data_fim = null }) {
    const { tipoAlvoNorm, alvoIdStr, valor, cleanInicio, cleanFim } = this._validatePromotion({
      nome, tipo_alvo, alvo_id, tipo_desconto, valor_desconto, data_inicio, data_fim
    });

    const stmt = this.db.prepare(`
      INSERT INTO promocoes (
        nome, tipo_alvo, alvo_id, tipo_desconto, valor_desconto, data_inicio, data_fim, ativo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1)
    `);

    const info = stmt.run(
      nome.trim(),
      tipoAlvoNorm,
      alvoIdStr,
      tipo_desconto,
      valor,
      cleanInicio,
      cleanFim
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

    const { tipoAlvoNorm, alvoIdStr, valor, cleanInicio, cleanFim } = this._validatePromotion({
      nome, tipo_alvo, alvo_id, tipo_desconto, valor_desconto, data_inicio, data_fim
    });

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
      tipoAlvoNorm,
      alvoIdStr,
      tipo_desconto,
      valor,
      cleanInicio,
      cleanFim,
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
   * Retorna promoções atualmente ativas considerando vigência de datas em horário local
   */
  getActivePromotions(refDate = new Date()) {
    const now = refDate instanceof Date ? refDate : new Date(refDate);
    const promos = this.db.prepare('SELECT * FROM promocoes WHERE ativo = 1').all();
    return promos.filter(promo => {
      const start = this._parsePromoDate(promo.data_inicio, false);
      const end = this._parsePromoDate(promo.data_fim, true);
      if (start && start > now) return false;
      if (end && end < now) return false;
      return true;
    });
  }

  /**
   * Calcula o melhor desconto promocional aplicável a um produto
   */
  calculateBestDiscount(produto_id, categoria_id, precoVenda, refDate = new Date()) {
    const basePrice = Number(precoVenda) || 0;
    if (basePrice <= 0) {
      return { desconto: 0, promocao: null };
    }

    const activePromos = this.getActivePromotions(refDate);
    const prodIdStr = produto_id !== null && produto_id !== undefined ? String(produto_id).trim() : '';
    const catIdStr = categoria_id !== null && categoria_id !== undefined ? String(categoria_id).trim() : '';

    let maxDiscount = 0;
    let appliedPromo = null;

    for (const promo of activePromos) {
      const tipoAlvo = String(promo.tipo_alvo || '').trim().toUpperCase();
      const targetIds = this._splitIds(promo.alvo_id);
      let matches = false;

      if (tipoAlvo === 'PRODUTO') {
        if (prodIdStr && targetIds.includes(prodIdStr)) {
          matches = true;
        }
      } else if (tipoAlvo === 'CATEGORIA') {
        if (catIdStr && targetIds.includes(catIdStr)) {
          matches = true;
        }
      }

      if (matches) {
        let rawDiscount = 0;
        if (promo.tipo_desconto === 'PORCENTAGEM') {
          rawDiscount = (basePrice * Number(promo.valor_desconto)) / 100;
        } else if (promo.tipo_desconto === 'VALOR_FIXO') {
          rawDiscount = Math.min(basePrice, Number(promo.valor_desconto));
        }

        const discount = Math.min(basePrice, Math.max(0, Math.round((rawDiscount + Number.EPSILON) * 100) / 100));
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
