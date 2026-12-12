import crypto from 'crypto';

export const SECURITY_HEADERS = [
  'Content-Security-Policy',
  'Strict-Transport-Security',
  'X-Content-Type-Options',
  'X-Frame-Options',
  'Referrer-Policy',
] as const;

export function hashPassword(password: string): string {
  return crypto.createHash('sha256').update(password).digest('hex');
}

export function verifyPassword(password: string, hash: string): boolean {
  try {
    const a = Buffer.from(hashPassword(password));
    const b = Buffer.from(hash);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function isValidUsername(username: string): boolean {
  return username.length > 0 && username.length <= 64;
}

export function isValidPassword(password: string): boolean {
  return password.length >= 8 && password.length <= 128;
}

/**
 * Fail-closed auth config. In production, missing env vars mean
 * the app must refuse to sign/verify rather than fall back to
 * known defaults. In development, falls back to admin/changeme123
 * for local convenience.
 */
export function getAuthConfig(): {
  username: string;
  passwordHash: string;
  secretKey: string;
  isProduction: boolean;
} | null {
  const isProduction = process.env.NODE_ENV === 'production';

  const username = process.env.BUDDY_USERNAME;
  const passwordHash = process.env.BUDDY_PASSWORD_HASH;
  const secretKey = process.env.AUTH_SECRET;

  if (!isProduction) {
    return {
      username: username || 'admin',
      passwordHash: passwordHash || hashPassword('changeme123'),
      secretKey: secretKey || 'buddybot-dev-secret-change-in-production',
      isProduction,
    };
  }

  if (!username || !passwordHash || !secretKey) {
    return null;
  }
  if (secretKey.length < 32) return null;

  return { username, passwordHash, secretKey, isProduction };
}
