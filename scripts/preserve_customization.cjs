const fs=require('node:fs');
const path=require('node:path');
const {createRequire}=require('node:module');
const {pathToFileURL}=require('node:url');

// Executado pelo runtime instalado ANTES da substituição do código pelo .exe.
// Lê os padrões da versão antiga, sem impor a marca da versão nova.
async function preserveCustomization(installDir) {
  const root=path.resolve(installDir),appRoot=path.join(root,'resources','app');
  const source=path.join(appRoot,'src','services','customizationService.js');
  if (!fs.existsSync(source)) throw new Error('Instalação existente não encontrada. Selecione a pasta onde o PDV está instalado.');
  process.chdir(root);
  const {DEFAULT_THEME_CONFIG:defaults}=await import(pathToFileURL(source).href);
  if (!defaults || typeof defaults.storeName!=='string') throw new Error('Não foi possível ler a identidade visual da versão instalada.');
  const databasePath=path.resolve(root,process.env.DB_PATH || 'pdv.db');
  if (!fs.existsSync(databasePath)) throw new Error('Banco existente não encontrado; atualização cancelada para preservar as configurações.');
  const Database=createRequire(path.join(appRoot,'package.json'))('better-sqlite3');
  const db=new Database(databasePath,{fileMustExist:true});
  try {
    const row=db.prepare("SELECT valor FROM configuracoes WHERE chave='customizacao_tema'").get();
    const saved=row?.valor?JSON.parse(row.valor):{};
    if (!saved || typeof saved!=='object' || Array.isArray(saved)) throw new Error('Personalização inválida; nenhuma configuração foi substituída.');
    const effective={...defaults,...saved,colors:{...defaults.colors,...saved.colors}};
    const serialized=JSON.stringify(effective);
    if (!row || serialized!==JSON.stringify(saved)) {
      db.prepare(`INSERT INTO configuracoes(chave,valor) VALUES('customizacao_tema',?)
        ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor`).run(serialized);
    }
    const backupDir=path.join(path.dirname(databasePath),'backups');
    fs.mkdirSync(backupDir,{recursive:true});
    await db.backup(path.join(backupDir,'pre-patch-personalizacao-'+Date.now()+'.db'));
    console.log('PERSONALIZACAO_PRESERVADA');
  } finally {db.close();}
}

if (require.main===module) {
  if (!process.argv[2]) {console.error('Pasta de instalação obrigatória.');process.exitCode=1;}
  else preserveCustomization(process.argv[2]).catch(error=>{console.error(error.message);process.exitCode=1;});
}
module.exports={preserveCustomization};
