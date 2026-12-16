import type { Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';

const PASSWORD_SALT_PREFIX = 'vec-al-v1:';
const SESSION_COOKIE_NAME = 'vec_al_admin_session';
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

const encoder = new TextEncoder();

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const bytesA = encoder.encode(a);
  const bytesB = encoder.encode(b);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

export async function hashAdminPassword(plainPassword: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(`${PASSWORD_SALT_PREFIX}${plainPassword}`)
  );
  return toHex(digest);
}

export async function getStoredAdminPasswordHash(db: D1Database): Promise<string | null> {
  const row = await db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .bind('admin_password_hash')
    .first<{ value: string }>();
  return row?.value ?? null;
}

export async function verifyAdminPassword(db: D1Database, plainPassword: string): Promise<boolean> {
  const storedHash = await getStoredAdminPasswordHash(db);
  if (!storedHash) return false;
  const candidateHash = await hashAdminPassword(plainPassword);
  return constantTimeEqualHex(storedHash, candidateHash);
}

async function signPayload(payload: string, secretMaterial: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(`hmac-session:${secretMaterial}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return toHex(sig);
}

export async function createAdminSessionToken(db: D1Database): Promise<string> {
  const storedHash = await getStoredAdminPasswordHash(db);
  if (!storedHash) {
    throw new Error('Admin password is not configured in database');
  }
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const nonce = crypto.randomUUID();
  const payload = `${exp}.${nonce}`;
  const sig = await signPayload(payload, storedHash);
  return `${payload}.${sig}`;
}

export async function verifyAdminSessionToken(db: D1Database, token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const storedHash = await getStoredAdminPasswordHash(db);
  if (!storedHash) return false;
  const expectedSig = await signPayload(`${expStr}.${nonce}`, storedHash);
  return constantTimeEqualHex(sig, expectedSig);
}

export function extractSessionToken(c: Context<{ Bindings: Env }>): string | undefined {
  const authHeader = c.req.header('Authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return getCookie(c, SESSION_COOKIE_NAME);
}

export async function isRequestAdmin(c: Context<{ Bindings: Env }>): Promise<boolean> {
  const token = extractSessionToken(c);
  return verifyAdminSessionToken(c.env.DB, token);
}

export function setAdminSessionCookie(c: Context<{ Bindings: Env }>, token: string): void {
  const isHttps = new URL(c.req.url).protocol === 'https:';
  setCookie(c, SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: isHttps,
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearAdminSessionCookie(c: Context<{ Bindings: Env }>): void {
  deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
}
