import crypto from 'node:crypto';
import { env } from '../config/env.js';

const ALGORITHM = 'aes-256-gcm';

function resolveKeyBuffer() {
  if (!env.encryptionKey) {
    throw new Error('ENCRYPTION_KEY is required for encrypting integration credentials');
  }
  if (/^[0-9a-fA-F]{64}$/.test(env.encryptionKey)) {
    return Buffer.from(env.encryptionKey, 'hex');
  }
  const base64Buf = Buffer.from(env.encryptionKey, 'base64');
  if (base64Buf.length === 32) {
    return base64Buf;
  }
  return crypto.createHash('sha256').update(env.encryptionKey).digest();
}

export function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

export function generateSecureToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function signHmac(payload) {
  const key = resolveKeyBuffer();
  return crypto.createHmac('sha256', key).update(String(payload)).digest('base64url');
}

export function verifyHmac(payload, signature) {
  if (!signature) return false;
  const expected = signHmac(payload);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(signature), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function encryptSecret(plaintext) {
  const key = resolveKeyBuffer();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(payload) {
  const key = resolveKeyBuffer();
  const parts = String(payload || '').split(':');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted secret payload');
  }
  const [ivHex, tagHex, dataHex] = parts;
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final()
  ]);
  return decrypted.toString('utf8');
}

export function generateMeetingCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(9);
  let raw = '';
  for (let i = 0; i < 9; i += 1) {
    raw += alphabet[bytes[i] % alphabet.length];
  }
  return `${raw.slice(0, 3)}-${raw.slice(3, 6)}-${raw.slice(6, 9)}`;
}
