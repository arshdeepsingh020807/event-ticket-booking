import { describe, expect, it, vi } from 'vitest';
import { TtlCache } from '../../src/utils/ttl-cache.js';

describe('TtlCache', () => {
  it('shares in-flight loads, expires entries and forgets failures', async () => {
    vi.useFakeTimers();
    const cache = new TtlCache<number>(1000);
    const load = vi.fn().mockResolvedValue(1);
    await Promise.all([cache.get('k', load), cache.get('k', load)]);
    expect(load).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1001);
    await cache.get('k', load);
    expect(load).toHaveBeenCalledTimes(2);
    const failing = vi.fn().mockRejectedValueOnce(new Error('db')).mockResolvedValue(2);
    await expect(cache.get('f', failing)).rejects.toThrow('db');
    expect(await cache.get('f', failing)).toBe(2);
    vi.useRealTimers();
  });
});
