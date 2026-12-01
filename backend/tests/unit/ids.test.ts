import { describe, expect, it } from 'vitest';
import { bookingReference, randomToken, slugify } from '../../src/utils/ids.js';

describe('ids', () => {
  it('generates readable references and 128-bit tokens', () => {
    expect(bookingReference()).toMatch(/^HF[0-9A-HJKMNP-TV-Z]{8}$/);
    expect(randomToken()).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(slugify('Hamlet, Retold — Ünïcode!')).toBe('hamlet-retold-unicode');
  });
});
