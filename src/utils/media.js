import path from 'node:path';
import fs from 'node:fs';
import { containedPath } from './archive.js';
export function resolveMediaPath(url, uploadRoot, publicRoot) {
  let relative = decodeURIComponent(String(url).replace(/^media:\/\/?/,''));
  relative = relative.replace(/^app\//,'').replace(/^[/\\]+/,'');
  const isUpload = relative.startsWith('uploads/');
  const isPublic = relative.startsWith('public/');
  if (!isUpload && !isPublic) throw new Error('Mídia fora dos diretórios permitidos.');
  const root = path.resolve(isUpload ? uploadRoot : publicRoot);
  const target = containedPath(root,relative.slice(isUpload ? 8 : 7));
  let current = target;
  while (current !== root) {
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) throw new Error('Links não são permitidos na mídia.');
    current = path.dirname(current);
  }
  if (fs.existsSync(root) && fs.lstatSync(root).isSymbolicLink()) throw new Error('Diretório de mídia inválido.');
  if (!/\.(?:webp|png|jpe?g|gif|ico)$/i.test(target)) throw new Error('Tipo de mídia não permitido.');
  return target;
}
