import routesConfig from './routes.json';

export interface RouteSeoMetadata {
  path: string;
  title: string;
  description: string; // 120–160 chars optimal for Google Search
  ogDescription: string; // <= 125 chars optimal for WhatsApp/X/Discord mobile previews
  keywords: string;
  imagePath: string;
  imageAlt: string;
  robots?: string;
  ogType?: 'website' | 'article';
  defaultRole?: 'TEACHER' | 'STUDENT';
  defaultView?: string;
  eyebrow?: string;
  isNotFound?: boolean;
}

export const DEFAULT_SITE_NAME = routesConfig.siteName;
export const DEFAULT_LOCALE = routesConfig.locale;
export const DEFAULT_THEME_COLOR = routesConfig.themeColor;
export const DEFAULT_PUBLIC_APP_URL = routesConfig.defaultPublicAppUrl;

export const SEO_ROUTES: RouteSeoMetadata[] = routesConfig.routes as RouteSeoMetadata[];
export const NOT_FOUND_ROUTE_META: RouteSeoMetadata = routesConfig.notFound as RouteSeoMetadata;

export function normalizeSeoPath(pathname: string): string {
  const withoutQuery = (pathname || '/').split('?')[0].split('#')[0];
  const trimmed = withoutQuery.replace(/\/+$/, '');
  if (!trimmed || trimmed === '/index.html') return '/';
  return trimmed.toLowerCase();
}

export function isKnownSeoRoute(pathname: string): boolean {
  const normalized = normalizeSeoPath(pathname);
  return SEO_ROUTES.some((route) => route.path === normalized);
}

export function getRouteSeoMetadata(pathname: string): RouteSeoMetadata {
  const normalized = normalizeSeoPath(pathname);
  const matched = SEO_ROUTES.find((route) => route.path === normalized);
  return matched || NOT_FOUND_ROUTE_META;
}

export function resolvePublicOrigin(candidateOrigin?: string): string {
  const envUrl =
    (typeof process !== 'undefined' && process.env && (process.env.APP_URL || process.env.VITE_APP_URL)) ||
    '';

  const normalizeOrigin = (rawOrigin: string): { origin: string; isLocal: boolean } | null => {
    const clean = rawOrigin.trim().replace(/\/+$/, '');
    if (!clean) return null;
    try {
      const parsed = new URL(clean.startsWith('http') ? clean : `https://${clean}`);
      const host = parsed.hostname.toLowerCase();
      const isLocal =
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '0.0.0.0' ||
        host.endsWith('.local');
      if (!isLocal && parsed.protocol === 'http:') {
        parsed.protocol = 'https:';
      }
      return { origin: `${parsed.protocol}//${parsed.host}`, isLocal };
    } catch {
      return null;
    }
  };

  const parsedCandidate = candidateOrigin ? normalizeOrigin(candidateOrigin) : null;
  if (parsedCandidate && !parsedCandidate.isLocal) {
    return parsedCandidate.origin;
  }

  const parsedEnv = envUrl ? normalizeOrigin(envUrl) : null;
  if (parsedCandidate && parsedCandidate.isLocal) {
    return parsedCandidate.origin;
  }

  return parsedEnv?.origin || DEFAULT_PUBLIC_APP_URL;
}
