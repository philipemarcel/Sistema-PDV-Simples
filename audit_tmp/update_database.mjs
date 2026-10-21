import fs from 'node:fs';
const file='src/config/database.js';
let source=fs.readFileSync(file,'utf8');
source=source.replace(/(    console\.error\('\[DB MIGRATION\][^\n]+\n)(    try \{ db\.pragma\('foreign_keys = ON'\); \} catch \(e\) \{\}\r?\n)?/g, '$1    throw err;\n');
const start=source.indexOf('export function getDatabase('),end=source.indexOf('export function closeDatabase()',start);
source=source.slice(0,start)+`export function getDatabase(customPath = null) {
  if (process.env.NODE_TEST_CONTEXT && !process.env.PDV_TEST_ROOT) throw new Error('Use npm test para isolar banco e uploads.');
  if (customPath) closeDatabase();
  if (dbInstance) return dbInstance;
  const dbPath = customPath || process.env.DB_PATH || ENV.DB_PATH;
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(dbPath)), {recursive:true});
  const db = new Database(dbPath);
  try {
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.pragma('synchronous = NORMAL');
    applyMigrations(db);
    db.exec(fs.readFileSync(path.resolve(__dirname, '../db/schema.sql'), 'utf8'));
    applyMigrations(db);
    applyBusinessMigrations(db);
    dbInstance = db;
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

`+source.slice(end);
fs.writeFileSync(file,source);
