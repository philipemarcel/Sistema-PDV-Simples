import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

export const DEFAULT_GITHUB_REPO = 'philipemarcel/Sistema-PDV-Simples';
export const BUNDLED_AUTH_REL_PATH = path.join('src', 'config', 'update-auth.local.json');

const KEY_CONTEXT = 'pdv-simples-phystems-bundled-release-auth:v1';

function deriveAesKey(saltBuffer) {
  return crypto.createHash('sha256').update(KEY_CONTEXT).update(saltBuffer).digest();
}

export function getBundledAuthPath(appRoot) {
  return path.join(path.resolve(appRoot), BUNDLED_AUTH_REL_PATH);
}

/**
 * Valida que apenas um Fine-grained Personal Access Token (github_pat_...)
 * somente leitura possa ser embutido no instalador/patch distribuido.
 */
export function assertValidInstallerReadOnlyToken(rawToken) {
  const token = String(rawToken || '').trim();
  if (!token) {
    throw new Error('Token do instalador vazio.');
  }
  if (/\s/.test(token)) {
    throw new Error('Token do instalador invalido: contem espacos ou quebras de linha.');
  }
  if (/^gh[pousr]_/i.test(token)) {
    throw new Error(
      'Tokens classicos ou de app (ghp_, gho_, ghu_, ghs_, ghr_) nao sao permitidos no instalador distribuido. Gere um Fine-grained PAT (github_pat_...) com permissao exclusivamente Contents: Read-only.'
    );
  }
  if (!token.startsWith('github_pat_') || token.length < 30) {
    throw new Error(
      'GITHUB_INSTALLER_TOKEN deve ser um Fine-grained Personal Access Token valido (prefixo github_pat_...) com permissao somente leitura.'
    );
  }
  return token;
}

export function encodeBundledUpdateAuth({ token, repo = DEFAULT_GITHUB_REPO }) {
  const validatedToken = assertValidInstallerReadOnlyToken(token);
  const cleanRepo = String(repo || DEFAULT_GITHUB_REPO).trim() || DEFAULT_GITHUB_REPO;
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveAesKey(salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(KEY_CONTEXT, 'utf8'));
  const plaintext = JSON.stringify({ repo: cleanRepo, token: validatedToken, v: 1 });
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: 1,
    s: salt.toString('base64'),
    i: iv.toString('base64'),
    t: tag.toString('base64'),
    d: encrypted.toString('base64')
  };
}

export function decodeBundledUpdateAuth(payload) {
  if (!payload || typeof payload !== 'object' || payload.v !== 1) return null;
  if (!payload.s || !payload.i || !payload.t || !payload.d) return null;
  try {
    const salt = Buffer.from(payload.s, 'base64');
    const iv = Buffer.from(payload.i, 'base64');
    const tag = Buffer.from(payload.t, 'base64');
    const data = Buffer.from(payload.d, 'base64');
    if (salt.length !== 16 || iv.length !== 12 || tag.length !== 16) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', deriveAesKey(salt), iv);
    decipher.setAAD(Buffer.from(KEY_CONTEXT, 'utf8'));
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted);
    const token = String(parsed?.token || '').trim();
    const repo = String(parsed?.repo || DEFAULT_GITHUB_REPO).trim() || DEFAULT_GITHUB_REPO;
    if (!token) return null;
    return { repo, token };
  } catch (_err) {
    return null;
  }
}

export function loadBundledUpdateAuth(appRoot, { allowInTest = false } = {}) {
  if (!appRoot) return null;
  if (!allowInTest && (process.env.NODE_ENV === 'test' || process.env.PDV_TEST_ROOT)) {
    return null;
  }
  const authPath = getBundledAuthPath(appRoot);
  if (!fs.existsSync(authPath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(authPath, 'utf8'));
    return decodeBundledUpdateAuth(raw);
  } catch (_err) {
    return null;
  }
}

export function writeBundledUpdateAuth(appRoot, { token = '', repo = DEFAULT_GITHUB_REPO, removeWhenUnset = true } = {}) {
  const authPath = getBundledAuthPath(appRoot);
  const cleanToken = String(token || '').trim();
  const cleanRepo = String(repo || DEFAULT_GITHUB_REPO).trim() || DEFAULT_GITHUB_REPO;

  if (!cleanToken) {
    if (removeWhenUnset && fs.existsSync(authPath)) {
      fs.unlinkSync(authPath);
    }
    return { configured: false, repo: cleanRepo, path: authPath };
  }

  const encoded = encodeBundledUpdateAuth({ token: cleanToken, repo: cleanRepo });
  fs.mkdirSync(path.dirname(authPath), { recursive: true });
  fs.writeFileSync(authPath, JSON.stringify(encoded) + '\n', 'utf8');
  return { configured: true, repo: cleanRepo, path: authPath };
}

export function syncBundledUpdateAuthFromEnv(rootDir, envSource = null) {
  const resolvedRoot = path.resolve(rootDir);
  if (!envSource) {
    const envFile = path.join(resolvedRoot, '.env');
    if (fs.existsSync(envFile)) {
      dotenv.config({ path: envFile });
    }
  }
  const env = envSource || process.env;
  const token = String(env.GITHUB_INSTALLER_TOKEN || '').trim();
  const repo = String(env.GITHUB_REPO || DEFAULT_GITHUB_REPO).trim() || DEFAULT_GITHUB_REPO;
  return writeBundledUpdateAuth(resolvedRoot, { token, repo, removeWhenUnset: true });
}
