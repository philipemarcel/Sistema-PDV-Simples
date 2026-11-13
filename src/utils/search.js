const registeredDbs = new WeakSet();

/**
 * Normaliza texto para buscas insensíveis a maiúsculas/minúsculas e acentuação.
 */
export function normalizeSearchText(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Registra a função customizada NORM_TEXT no banco SQLite uma única vez por instância.
 */
export function ensureSqliteNormText(db) {
  if (!db || registeredDbs.has(db)) return;
  db.function('NORM_TEXT', { deterministic: true }, (val) => normalizeSearchText(val));
  registeredDbs.add(db);
}
