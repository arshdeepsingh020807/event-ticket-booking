import { describe, expect, it } from 'vitest';
import { fulltextQuery } from '../../src/repositories/catalog-repository.js';

describe('search sanitising', () => {
  it('keeps only words and makes each a required prefix', () => {
    expect(fulltextQuery('Neon  monsoon!')).toBe('+neon* +monsoon*');
    expect(fulltextQuery("' OR 1=1 --")).toBe('+or*');
    expect(fulltextQuery('% _ -')).toBeNull();
    expect(fulltextQuery('a b c d e f g h i j k')).toBeNull();
  });
});
