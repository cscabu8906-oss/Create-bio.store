declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    __CB_GA_SERVER_ID?: string;
  }
}

const VALID_GA_ID_REGEX = /^(G|GT|AW)-[A-Z0-9]{4,20}$/;

export function normalizeGaId(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  return VALID_GA_ID_REGEX.test(cleaned) ? cleaned : '';
}

export function syncGscVerificationMeta(rawCode: string): void {
  if (typeof document === 'undefined') return;
  let code = rawCode.trim();
  const match = /content\s*=\s*["']([^"']+)["']/i.exec(code);
  if (match) code = match[1].trim();
  code = code.replace(/^google-site-verification=/i, '').replace(/[^A-Za-z0-9._-]/g, '');

  const existing = document.querySelector(
    'meta[name="google-site-verification"]'
  ) as HTMLMetaElement | null;

  if (!code) {
    if (existing) existing.remove();
    return;
  }

  if (existing) {
    existing.setAttribute('content', code);
  } else {
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'google-site-verification');
    meta.setAttribute('content', code);
    document.head.appendChild(meta);
  }
}

export function initGoogleAnalytics(rawId: string): string {
  if (typeof window === 'undefined' || typeof document === 'undefined') return '';
  const gaId = normalizeGaId(rawId);
  if (!gaId) return '';

  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== 'function') {
    window.gtag = function gtag(...args: unknown[]) {
      window.dataLayer?.push(args);
    };
    window.gtag('js', new Date());
  }

  const existingScript = document.querySelector(`script[data-ga-id="${gaId}"]`);
  if (!existingScript && window.__CB_GA_SERVER_ID !== gaId) {
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
    script.setAttribute('data-ga-id', gaId);
    document.head.appendChild(script);
    window.gtag('config', gaId, { send_page_view: false });
  }

  return gaId;
}

export function trackPageView(rawId: string, pagePath: string, pageTitle?: string): void {
  if (typeof window === 'undefined') return;
  const gaId = normalizeGaId(rawId);
  if (!gaId || typeof window.gtag !== 'function') return;

  window.gtag('event', 'page_view', {
    send_to: gaId,
    page_path: pagePath,
    page_title: pageTitle || document.title,
    page_location: window.location.href,
  });
}

export function trackAnalyticsEvent(
  eventName: string,
  params?: Record<string, string | number | boolean>
): void {
  if (typeof window === 'undefined' || typeof window.gtag !== 'function') return;
  window.gtag('event', eventName, params || {});
}
