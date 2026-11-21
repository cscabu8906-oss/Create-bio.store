let cachedCsrfToken: string | null = null;

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export async function getCsrfToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh) {
    const fromCookie = readCookie('cb_csrf');
    if (fromCookie) {
      cachedCsrfToken = fromCookie;
      return fromCookie;
    }
    if (cachedCsrfToken) {
      return cachedCsrfToken;
    }
  }
  const res = await fetch('/api/auth/csrf', {
    credentials: 'include',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok || !contentType.includes('application/json')) {
    throw new Error(formatProxyError(res.status, await res.text()));
  }
  const data = (await res.json()) as { csrfToken: string };
  cachedCsrfToken = data.csrfToken;
  return cachedCsrfToken;
}

function isHtmlPayload(contentType: string, body: string): boolean {
  if (contentType.toLowerCase().includes('text/html')) return true;
  const trimmed = body.trim().toLowerCase();
  return trimmed.startsWith('<!doctype') || trimmed.startsWith('<html');
}

function formatProxyError(status: number, rawText?: string): string {
  if (status === 403) {
    return 'Access blocked (403 Forbidden). If this persists, refresh the page to renew your session—or, if self-hosted on Hostinger/Cloudflare, check ModSecurity / WAF rules for /api/ POST requests.';
  }
  if (status === 401) {
    return 'Your preview or login session expired. Please refresh the page and try again.';
  }
  if (status === 502 || status === 503 || status === 504) {
    return 'The server or upstream gateway is temporarily unavailable. Please try again in a moment.';
  }
  const cleaned = (rawText || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned ? `${cleaned} (${status})` : `Request failed (${status})`;
}

export interface ApiRequestOptions extends RequestInit {
  retryOnGateway?: boolean;
}

function isGatewayStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
  retryOnCsrf = true
): Promise<T> {
  const { retryOnGateway = false, ...fetchOptions } = options;
  const method = (fetchOptions.method || 'GET').toUpperCase();
  const headers = new Headers(fetchOptions.headers || {});
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (!headers.has('Content-Type') && fetchOptions.body) {
    headers.set('Content-Type', 'application/json');
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const token = await getCsrfToken();
    headers.set('X-CSRF-Token', token);
  }

  let res: Response;
  try {
    res = await fetch(path, {
      ...fetchOptions,
      method,
      headers,
      credentials: 'include',
    });
  } catch (networkErr) {
    if (retryOnGateway) {
      await new Promise((r) => setTimeout(r, 600));
      return apiRequest<T>(path, { ...fetchOptions, retryOnGateway: false }, retryOnCsrf);
    }
    throw networkErr;
  }

  const contentType = res.headers.get('content-type') || '';
  const rawText = await res.text();

  if (isHtmlPayload(contentType, rawText)) {
    if (retryOnGateway && isGatewayStatus(res.status)) {
      await new Promise((r) => setTimeout(r, 600));
      return apiRequest<T>(path, { ...fetchOptions, retryOnGateway: false }, retryOnCsrf);
    }
    throw new Error(formatProxyError(res.status, rawText));
  }

  let payload: Record<string, unknown> = {};
  if (rawText) {
    try {
      payload = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      payload = { error: rawText };
    }
  }

  if (!res.ok) {
    const errorMsg = typeof payload?.error === 'string' ? payload.error : '';
    if (res.status === 403 && retryOnCsrf && errorMsg.toLowerCase().includes('csrf')) {
      cachedCsrfToken = null;
      await getCsrfToken(true);
      return apiRequest<T>(path, options, false);
    }
    if (retryOnGateway && isGatewayStatus(res.status)) {
      await new Promise((r) => setTimeout(r, 600));
      return apiRequest<T>(path, { ...fetchOptions, retryOnGateway: false }, retryOnCsrf);
    }
    if (res.status === 401 && payload?.sessionExpired === true && typeof window !== 'undefined') {
      const scope = path.startsWith('/api/admin') ? 'admin' : 'user';
      window.dispatchEvent(
        new CustomEvent('cb:session-expired', {
          detail: { scope, message: errorMsg },
        })
      );
    }
    throw new Error(errorMsg || formatProxyError(res.status));
  }
  return payload as T;
}
