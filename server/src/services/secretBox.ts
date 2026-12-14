import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { config } from '../config.js';

/**
 * Reversible encryption for viewer passwords, so the author can show a
 * password again instead of issuing a new one. Login still checks the bcrypt
 * hash; this copy is only for display. AES-256-GCM, key derived from
 * PASSWORD_ENCRYPTION_KEY (falls back to CONTENT_TOKEN_SECRET).
 * If that secret changes, old copies can no longer be decrypted: the UI then
 * asks for a new password.
 */
function key() {
  return Buffer.from(hkdfSync('sha256', config().passwordEncryptionKey, 'html-share', 'viewer-password-v1', 32));
}

export function seal(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), ct.toString('base64url')].join(':');
}

/** Returns null if the value is missing or was sealed with another key. */
export function open(sealed: string | null | undefined): string | null {
  if (!sealed) return null;
  const [v, iv, tag, ct] = sealed.split(':');
  if (v !== 'v1' || !iv || !tag || !ct) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(ct, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
