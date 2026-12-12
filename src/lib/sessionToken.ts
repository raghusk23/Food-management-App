import crypto from 'node:crypto';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

const TOKEN_PREFIX = 'tc1.';
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface SessionTokenPayload {
  uid: string;
  email: string;
  name: string;
  role: string;
  iat: number;
  exp: number;
}

function getSigningSecret(): string {
  const configured =
    process.env['SESSION_SECRET'] ||
    process.env['SQL_PASSWORD'] ||
    process.env['SQL_ADMIN_PASSWORD'] ||
    `${firebaseConfig.projectId}:${firebaseConfig.apiKey}`;
  return `thalicount-session-v1:${configured}`;
}

/**
 * Hashes a plaintext password using scrypt with a random 16-byte salt.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

/**
 * Verifies a plaintext password against a stored scrypt hash in constant time.
 */
export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(`${padded}${'='.repeat(padLen)}`, 'base64');
}

function signSegment(segment: string): string {
  return toBase64Url(
    crypto.createHmac('sha256', getSigningSecret()).update(segment).digest(),
  );
}

/**
 * Issues a signed HMAC-SHA256 bearer session token for email/password authentication.
 */
export function createSessionToken(input: {
  uid: string;
  email: string;
  name: string;
  role: string;
}): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: SessionTokenPayload = {
    uid: input.uid,
    email: input.email,
    name: input.name,
    role: input.role,
    iat: nowSec,
    exp: nowSec + TOKEN_TTL_SECONDS,
  };
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const sig = signSegment(encodedPayload);
  return `${TOKEN_PREFIX}${encodedPayload}.${sig}`;
}

export function isLocalSessionToken(token: string): boolean {
  return token.startsWith(TOKEN_PREFIX);
}

/**
 * Validates and decodes a ThaliCount session token. Returns null when invalid or expired.
 */
export function verifySessionToken(token: string): SessionTokenPayload | null {
  if (!isLocalSessionToken(token)) return null;
  const body = token.slice(TOKEN_PREFIX.length);
  const dotIdx = body.indexOf('.');
  if (dotIdx <= 0) return null;

  const encodedPayload = body.slice(0, dotIdx);
  const providedSig = body.slice(dotIdx + 1);
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = signSegment(encodedPayload);
  const providedBuf = Buffer.from(providedSig, 'utf-8');
  const expectedBuf = Buffer.from(expectedSig, 'utf-8');
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(fromBase64Url(encodedPayload).toString('utf-8')) as SessionTokenPayload;
    if (!parsed.uid || !parsed.email || typeof parsed.exp !== 'number') return null;
    if (Math.floor(Date.now() / 1000) >= parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}
