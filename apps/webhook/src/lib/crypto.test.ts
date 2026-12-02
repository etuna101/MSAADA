import { describe, expect, it } from 'vitest';
import {
  computeAnonymousId,
  decryptPhone,
  encryptPhone,
  generateSessionCode,
  normalizeE164,
  signMetaPayload,
  verifyMetaSignature,
} from './crypto.js';

const TEST_HASH_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const TEST_ENC_KEY = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const TEST_APP_SECRET = 'meta-test-app-secret';

describe('crypto and privacy shield utilities', () => {
  it('normalizes phone numbers to E.164', () => {
    expect(normalizeE164('254712345678')).toBe('+254712345678');
    expect(normalizeE164('+254 712-345-678')).toBe('+254712345678');
    expect(() => normalizeE164('123')).toThrow();
  });

  it('verifies valid Meta signatures and rejects invalid or tampered payloads', () => {
    const rawBody = Buffer.from(JSON.stringify({ object: 'whatsapp_business_account', entry: [] }));
    const sig = signMetaPayload(rawBody, TEST_APP_SECRET);

    expect(verifyMetaSignature(rawBody, sig, TEST_APP_SECRET)).toBe(true);
    expect(verifyMetaSignature(rawBody, undefined, TEST_APP_SECRET)).toBe(false);
    expect(verifyMetaSignature(rawBody, 'sha256=deadbeef', TEST_APP_SECRET)).toBe(false);
    expect(
      verifyMetaSignature(
        rawBody,
        sig.replace(/.$/, sig.endsWith('0') ? '1' : '0'),
        TEST_APP_SECRET,
      ),
    ).toBe(false);

    const tamperedBody = Buffer.from(
      JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'x' }] }),
    );
    expect(verifyMetaSignature(tamperedBody, sig, TEST_APP_SECRET)).toBe(false);
  });

  it('computes deterministic HMAC anonymous IDs', () => {
    const id1 = computeAnonymousId('254712345678', TEST_HASH_SECRET);
    const id2 = computeAnonymousId('+254712345678', TEST_HASH_SECRET);
    const other = computeAnonymousId('+254799999999', TEST_HASH_SECRET);

    expect(id1).toHaveLength(64);
    expect(id1).toBe(id2);
    expect(id1).not.toBe(other);
  });

  it('encrypts and decrypts phone numbers with AES-256-GCM and detects tampering', () => {
    const encrypted1 = encryptPhone('254712345678', TEST_ENC_KEY);
    const encrypted2 = encryptPhone('254712345678', TEST_ENC_KEY);

    // Random 12-byte IV produces distinct ciphertexts for the same phone
    expect(encrypted1.iv).not.toBe(encrypted2.iv);
    expect(encrypted1.ciphertext).not.toBe(encrypted2.ciphertext);
    expect(decryptPhone(encrypted1, TEST_ENC_KEY)).toBe('+254712345678');
    expect(decryptPhone(encrypted2, TEST_ENC_KEY)).toBe('+254712345678');

    // Tamper with ciphertext
    const tamperedBuf = Buffer.from(encrypted1.ciphertext, 'base64');
    tamperedBuf[0] = (tamperedBuf[0] ?? 0) ^ 0xff;
    expect(() =>
      decryptPhone({ ...encrypted1, ciphertext: tamperedBuf.toString('base64') }, TEST_ENC_KEY),
    ).toThrow();

    // Tamper with auth tag
    const tamperedTag = Buffer.from(encrypted1.authTag, 'base64');
    tamperedTag[0] = (tamperedTag[0] ?? 0) ^ 0xff;
    expect(() =>
      decryptPhone({ ...encrypted1, authTag: tamperedTag.toString('base64') }, TEST_ENC_KEY),
    ).toThrow();
  });

  it('generates session codes matching MS-XXXX format', () => {
    for (let i = 0; i < 20; i++) {
      expect(generateSessionCode()).toMatch(/^MS-[1-9]\d{3}$/);
    }
  });
});
