import type { ErrorCode, PaginationMeta } from '@houseful/shared';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | 'NETWORK',
    message: string,
    readonly details?: unknown,
    readonly requestId?: string,
  ) {
    super(message);
  }
}

const csrfToken = () => /(?:^|;\s*)hf_csrf=([^;]+)/.exec(document.cookie)?.[1];

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

async function send(
  path: string,
  { method = 'GET', body, headers = {}, signal }: RequestOptions,
): Promise<Response> {
  const token = csrfToken();
  try {
    return await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(method !== 'GET' && token ? { 'X-CSRF-Token': token } : {}),
        ...headers,
      },
      body: body === undefined ? null : JSON.stringify(body),
      signal: signal ?? null,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK', 'You appear to be offline. Check your connection and try again.');
  }
}

async function toError(res: Response): Promise<ApiError> {
  const payload = (await res.json().catch(() => null)) as {
    error?: { code: ErrorCode; message: string; details?: unknown; requestId?: string };
  } | null;
  const e = payload?.error;
  return new ApiError(
    res.status,
    e?.code ?? 'INTERNAL',
    e?.message ?? 'Something went wrong. Please try again.',
    e?.details,
    e?.requestId,
  );
}

/** Calls the API and unwraps `{ data }`. A missing CSRF cookie is fetched once and the request retried. */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let res = await send(path, options);
  if (res.status === 403 && options.method && options.method !== 'GET') {
    const err = await toError(res.clone());
    if (err.code === 'CSRF_INVALID') {
      await send('/filters', {});
      res = await send(path, options);
    }
  }
  if (!res.ok) throw await toError(res);
  if (res.status === 204) return undefined as T;
  return ((await res.json()) as { data: T }).data;
}

// The type argument names the response shape declared in @houseful/shared; the server validates it, not this cast.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
export async function apiPage<T>(
  path: string,
  signal?: AbortSignal,
): Promise<{ data: T[]; meta: PaginationMeta }> {
  const res = await send(path, signal ? { signal } : {});
  if (!res.ok) throw await toError(res);
  return (await res.json()) as { data: T[]; meta: PaginationMeta };
}

export const newIdempotencyKey = () => crypto.randomUUID();
