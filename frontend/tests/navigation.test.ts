import { afterEach, describe, expect, it, vi } from 'vitest';
import { safeNext } from '../src/utils/navigation';

afterEach(() => {
  vi.restoreAllMocks();
  document.cookie = 'hf_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
});

describe('safeNext', () => {
  it('only allows same-site paths after sign-in', () => {
    expect(safeNext('/account?tab=profile')).toBe('/account?tab=profile');
    for (const bad of [
      'https://evil.example',
      '//evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
      null,
    ]) {
      expect(safeNext(bad)).toBe('/');
    }
  });
});
