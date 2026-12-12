import { describe, expect, it } from 'vitest';
import {
  createSessionToken,
  hashPassword,
  isLocalSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../sessionToken.ts';

describe('Password Hashing & Signed Session Tokens', () => {
  it('hashes and verifies passwords with unique per-user salts', () => {
    const hash1 = hashPassword('Owner@2026');
    const hash2 = hashPassword('Owner@2026');
    expect(hash1).not.toBe(hash2);
    expect(verifyPassword('Owner@2026', hash1)).toBe(true);
    expect(verifyPassword('WrongPassword', hash1)).toBe(false);
    expect(verifyPassword('Owner@2026', null)).toBe(false);
  });

  it('creates and validates HMAC-SHA256 session tokens and rejects tampered payloads', () => {
    const token = createSessionToken({
      uid: 'seed-admin-001',
      email: 'admin@thalicount.in',
      name: 'Raghavendra Rao',
      role: 'admin',
    });

    expect(isLocalSessionToken(token)).toBe(true);
    const decoded = verifySessionToken(token);
    expect(decoded?.email).toBe('admin@thalicount.in');
    expect(decoded?.role).toBe('admin');

    // Tamper with signature
    const tampered = `${token.slice(0, -4)}XXXX`;
    expect(verifySessionToken(tampered)).toBeNull();
    expect(verifySessionToken('firebase-jwt-token')).toBeNull();
  });
});
