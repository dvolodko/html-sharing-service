import bcrypt from 'bcryptjs';
import { randomInt } from 'node:crypto';

const COST = 11;

export function hashPassword(plain: string) {
  return bcrypt.hash(plain, COST);
}

export function verifyPassword(plain: string, hash: string) {
  return bcrypt.compare(plain, hash);
}

/** Hash used to equalize timing when a username does not exist. */
export const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', COST);

// No ambiguous characters (0/O, 1/l/I).
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

/** Human-friendly random password, e.g. "k7mq-x2vd-9hpt" (~59 bits). */
export function generatePassword(groups = 3, groupLen = 4) {
  const parts: string[] = [];
  for (let g = 0; g < groups; g++) {
    let s = '';
    for (let i = 0; i < groupLen; i++) s += ALPHABET[randomInt(ALPHABET.length)];
    parts.push(s);
  }
  return parts.join('-');
}

/** Viewers may type the password with spaces or in upper case. */
export function normalizeViewerPassword(input: string) {
  return input.trim().toLowerCase().replace(/\s+/g, '');
}
