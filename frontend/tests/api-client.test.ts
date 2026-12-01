import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from '../src/services/api';

afterEach(() => {
  vi.restoreAllMocks();
  document.cookie = 'hf_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
});

describe('api client', () => {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  it('sends the CSRF token on writes and unwraps data', async () => {
    document.cookie = 'hf_csrf=token123';
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(201, { data: { id: 'h1' } }));
    await expect(api('/holds', { method: 'POST', body: { a: 1 } })).resolves.toEqual({ id: 'h1' });
    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(headers['X-CSRF-Token']).toBe('token123');
  });

  it('refreshes a missing CSRF cookie once and retries', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(403, { error: { code: 'CSRF_INVALID', message: 'x', requestId: 'r' } }))
      .mockResolvedValueOnce(json(200, { data: {} }))
      .mockResolvedValueOnce(json(200, { data: 'ok' }));
    await expect(api('/auth/logout', { method: 'POST' })).resolves.toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('turns error bodies and network failures into ApiError', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      json(409, {
        error: { code: 'SEATS_UNAVAILABLE', message: 'Taken', requestId: 'r1', details: { seatIds: [3] } },
      }),
    );
    await expect(api('/holds', { method: 'POST', body: {} })).rejects.toMatchObject({
      status: 409,
      code: 'SEATS_UNAVAILABLE',
      details: { seatIds: [3] },
    });
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const err: unknown = await api('/events').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('NETWORK');
  });
});
