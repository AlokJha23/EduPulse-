/**
 * URL sanitization, form field validation, and safe HTTPS enforcement utilities.
 */

const BLOCKED_PROTOCOLS = /^(javascript|vbscript|file):/i;
const BLOCKED_HTML_DATA = /^data:\s*text\/html/i;

/**
 * Sanitizes external or attachment links so malformed/relative domains resolve cleanly
 * via https:// and unsafe protocols are blocked.
 */
export function sanitizeHref(rawUrl?: string | null): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed === '#' || trimmed === 'about:blank') return undefined;

  if (BLOCKED_PROTOCOLS.test(trimmed) || BLOCKED_HTML_DATA.test(trimmed)) {
    return undefined;
  }

  if (/^(https?:|mailto:|tel:|blob:)/i.test(trimmed) || trimmed.startsWith('data:')) {
    return trimmed;
  }

  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }

  if (trimmed.startsWith('/')) {
    return trimmed;
  }

  // Upgrade bare domain inputs like "www.example.com" or "meet.google.com/abc"
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }

  return undefined;
}

export function isValidEmail(email: string): boolean {
  const value = email.trim();
  if (!value) return false;
  return /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(value);
}

export function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/[^\d]/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

export function isValidHttpUrl(rawUrl: string): boolean {
  const safe = sanitizeHref(rawUrl);
  if (!safe) return false;
  return /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(safe);
}

export function isValidYear(year: string): boolean {
  const trimmed = year.trim();
  if (!/^\d{4}$/.test(trimmed)) return false;
  const num = Number(trimmed);
  return num >= 1800 && num <= new Date().getFullYear() + 1;
}

/**
 * Redirects plain HTTP requests to HTTPS on live non-local hostnames.
 */
export function enforceHttpsInBrowser(): void {
  if (typeof window === 'undefined') return;
  try {
    const { protocol, hostname, href } = window.location;
    if (protocol !== 'http:') return;
    const isLocalHost =
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '0.0.0.0' ||
      hostname === '[::1]' ||
      hostname.endsWith('.local') ||
      /^10\./.test(hostname) ||
      /^192\.168\./.test(hostname) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(hostname);

    if (!isLocalHost && href.startsWith('http://')) {
      window.location.replace(`https://${href.slice(7)}`);
    }
  } catch {
    // Ignore in restricted contexts
  }
}
