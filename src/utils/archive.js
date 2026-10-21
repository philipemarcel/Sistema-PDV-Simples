import path from 'node:path';
import fs from 'node:fs';

export function containedPath(root, relative) {
  if (typeof relative !== 'string' || !relative || relative.includes('\0') || relative.includes(':')) throw new Error('Caminho de arquivo inválido.');
  const name = relative.replace(/\\/g,'/');
  if (path.posix.isAbsolute(name) || path.win32.isAbsolute(name) || name.split('/').some(part => part === '..' || part === '.')) throw new Error('Caminho de arquivo proibido: ' + relative);
  const result = path.resolve(root,name);
  const suffix = path.relative(path.resolve(root),result);
  if (!suffix || suffix.startsWith('..') || path.isAbsolute(suffix)) throw new Error('Arquivo fora do diretório permitido.');
  return result;
}

export function validateArchive(zip) {
  const names = new Set();
  for (const entry of zip.getEntries()) {
    const name = entry.entryName.replace(/\/$/,'');
    containedPath(path.resolve('archive-validation'),name);
    const key = name.toLowerCase();
    if (names.has(key)) throw new Error('Arquivo duplicado no pacote: ' + name);
    names.add(key);
    if (((entry.attr >>> 16) & 0o170000) === 0o120000) throw new Error('Links simbólicos não são permitidos no pacote.');
  }
}

export function extractArchive(zip, root) {
  validateArchive(zip);
  for (const entry of zip.getEntries()) {
    const target = containedPath(root,entry.entryName.replace(/\/$/,''));
    if (entry.isDirectory) fs.mkdirSync(target,{recursive:true});
    else {
      fs.mkdirSync(path.dirname(target),{recursive:true});
      fs.writeFileSync(target,entry.getData());
    }
  }
}
