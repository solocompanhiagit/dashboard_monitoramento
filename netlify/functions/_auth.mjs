import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const JWT_SECRET =
  process.env.JWT_SECRET ||
  process.env.SOLOECIA_JWT_SECRET ||
  'soloecia-agritech-jwt-secret-2026-prod';

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input) {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function hashPassword(password) {
  return crypto.createHash('sha256').update(`soloecia-v2:${password}`).digest('hex');
}

export function signJwt(payload, expiresInSeconds = 60 * 60 * 12) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = base64UrlEncode(
    JSON.stringify({
      ...payload,
      iat: now,
      exp: now + expiresInSeconds,
    })
  );
  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

export function verifyJwt(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  try {
    const parsed = JSON.parse(base64UrlDecode(body));
    if (parsed.exp && parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function extractBearerToken(headers = {}) {
  const raw = headers.authorization || headers.Authorization || '';
  if (typeof raw !== 'string') return null;
  const match = raw.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export function resolveServerDataPath(...segments) {
  const candidates = [
    path.join(process.cwd(), 'server-data', ...segments),
    path.join('/var/task', 'server-data', ...segments),
  ];

  // Safe ESM fallback (only when import.meta.url is defined, e.g. native ESM / Vitest)
  try {
    if (typeof import.meta !== 'undefined' && import.meta.url) {
      const fileDir = path.dirname(
        decodeURIComponent(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1')
      );
      candidates.push(path.join(fileDir, '..', '..', 'server-data', ...segments));
    }
  } catch {
    // Ignored in CJS-bundled Lambda runtimes
  }

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0];
}

export function readJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

export function jsonResponse(statusCode, data) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, private',
    },
    body: JSON.stringify(data),
  };
}
