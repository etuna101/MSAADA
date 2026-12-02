import crypto from 'node:crypto';

export interface EncryptedSecret {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: number;
}

/**
 * Normalizes a WhatsApp phone number to E.164 format (+254...).
 * Meta sends digits without `+`; we always normalize before hashing or encrypting.
 */
export function normalizeE164(rawPhone: string): string {
  const digits = rawPhone.replace(/[^\d]/g, '');
  if (digits.length < 7 || digits.length > 15) {
    throw new Error('Invalid phone number length');
  }
  return `+${digits}`;
}

/**
 * Verifies Meta's X-Hub-Signature-256 header against the raw request body
 * using constant-time comparison.
 */
export function verifyMetaSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  appSecret: string,
): boolean {
  if (!signatureHeader || !appSecret) {
    return false;
  }

  const prefix = 'sha256=';
  if (!signatureHeader.startsWith(prefix)) {
    return false;
  }

  const providedHex = signatureHeader.slice(prefix.length).trim();
  if (!/^[0-9a-fA-F]{64}$/.test(providedHex)) {
    return false;
  }

  const expectedHex = crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');

  const providedBuf = Buffer.from(providedHex, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');

  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

/**
 * Signs a raw payload with sha256=<hex> (used by local simulator and tests).
 */
export function signMetaPayload(rawBody: Buffer | string, appSecret: string): string {
  const buf = typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : rawBody;
  const hex = crypto.createHmac('sha256', appSecret).update(buf).digest('hex');
  return `sha256=${hex}`;
}

/**
 * Computes a deterministic, non-reversible anonymous ID for a normalized E.164 phone number.
 */
export function computeAnonymousId(phoneE164: string, hashSecret: string): string {
  if (!hashSecret || hashSecret.length < 16) {
    throw new Error('PHONE_HASH_SECRET must be at least 16 characters');
  }
  const normalized = normalizeE164(phoneE164);
  return crypto.createHmac('sha256', hashSecret).update(normalized, 'utf8').digest('hex');
}

function parseAes256Key(keyHex: string): Buffer {
  const clean = keyHex.trim();
  if (!/^[0-9a-fA-F]{64}$/.test(clean)) {
    throw new Error('PHONE_ENC_KEY must be a 64-character hex string (32 bytes)');
  }
  return Buffer.from(clean, 'hex');
}

/**
 * Encrypts an E.164 phone number using AES-256-GCM with a random 12-byte IV.
 */
export function encryptPhone(phoneE164: string, keyHex: string, keyVersion = 1): EncryptedSecret {
  const normalized = normalizeE164(phoneE164);
  const key = parseAes256Key(keyHex);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(normalized, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    keyVersion,
  };
}

/**
 * Decrypts a stored contact_secrets row back to E.164 phone number (server-side only).
 */
export function decryptPhone(
  secret: Pick<EncryptedSecret, 'ciphertext' | 'iv' | 'authTag'>,
  keyHex: string,
): string {
  const key = parseAes256Key(keyHex);
  const iv = Buffer.from(secret.iv, 'base64');
  const authTag = Buffer.from(secret.authTag, 'base64');
  const ciphertext = Buffer.from(secret.ciphertext, 'base64');

  if (iv.length !== 12) {
    throw new Error('Invalid IV length');
  }
  if (authTag.length !== 16) {
    throw new Error('Invalid auth tag length');
  }

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Generates a unique human-friendly session code in format "MS-4092".
 */
export function generateSessionCode(): string {
  const num = crypto.randomInt(1000, 10000);
  return `MS-${num}`;
}
