import { createHash, randomBytes, randomInt } from 'node:crypto';

/** 22-character URL-safe token carrying 128 bits of randomness (holds, ticket codes). */
export const randomToken = () => randomBytes(16).toString('base64url');

/** Crockford base32 without I, L, O, U so references read clearly over the phone. */
const REFERENCE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function bookingReference(): string {
  let ref = 'HF';
  for (let i = 0; i < 8; i++) ref += REFERENCE_ALPHABET.charAt(randomInt(REFERENCE_ALPHABET.length));
  return ref;
}

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 140);
}
