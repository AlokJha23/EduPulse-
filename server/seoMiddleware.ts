import express from 'express';
import {
  DEFAULT_LOCALE,
  DEFAULT_SITE_NAME,
  SEO_ROUTES,
  getRouteSeoMetadata,
  resolvePublicOrigin,
} from '../src/seo/metadata';

function escapeHtmlAttr(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeJsonLd(obj: unknown): string {
  return JSON.stringify(obj, null, 2).replace(/</g, '\\u003c');
}

export function resolveRequestOrigin(req: express.Request): string {
  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const hostname = hostHeader.split(':')[0].toLowerCase();
  const isLocal =
    !hostname ||
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0' ||
    hostname.endsWith('.local');

  if (!hostHeader) {
    return resolvePublicOrigin();
  }
  const proto = isLocal
    ? String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim().toLowerCase()
    : 'https';

  return resolvePublicOrigin(`${proto}://${hostHeader}`);
}

export function injectRouteSeoIntoHtml(
  templateHtml: string,
  req: express.Request
): { html: string; statusCode: number } {
  const route = getRouteSeoMetadata(req.path);
  const origin = resolveRequestOrigin(req);
  const canonicalUrl = route.isNotFound
    ? `${origin}${req.path === '/' ? '/' : req.path}`
    : `${origin}${route.path}`;
  const absoluteImageUrl = `${origin}${route.imagePath}`;
  const absoluteLogoUrl = `${origin}/logo.png`;

  const jsonLdPayload = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        '@id': `${origin}/#app`,
        name: DEFAULT_SITE_NAME,
        url: origin,
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'All',
        description: route.description,
        image: absoluteImageUrl,
        screenshot: absoluteImageUrl,
        inLanguage: 'en-IN',
        publisher: {
          '@type': 'Organization',
          name: DEFAULT_SITE_NAME,
          url: origin,
          logo: {
            '@type': 'ImageObject',
            url: absoluteLogoUrl,
          },
        },
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
      },
      {
        '@type': 'WebPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: route.title,
        description: route.description,
        isPartOf: { '@id': `${origin}/#app` },
        primaryImageOfPage: {
          '@type': 'ImageObject',
          url: absoluteImageUrl,
          width: 1200,
          height: 630,
        },
      },
    ],
  };

  const seoBlock = `<!-- SEO:START -->
    <title>${escapeHtmlAttr(route.title)}</title>
    <meta name="description" content="${escapeHtmlAttr(route.description)}" />
    <meta name="keywords" content="${escapeHtmlAttr(route.keywords)}" />
    <meta name="robots" content="${escapeHtmlAttr(route.robots || 'index, follow')}" />
    <meta name="author" content="${DEFAULT_SITE_NAME}" />
    <link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />
    <link rel="image_src" href="${escapeHtmlAttr(absoluteImageUrl)}" />

    <!-- Open Graph Metadata -->
    <meta property="og:type" content="${escapeHtmlAttr(route.ogType || 'website')}" />
    <meta property="og:site_name" content="${DEFAULT_SITE_NAME}" />
    <meta property="og:locale" content="${DEFAULT_LOCALE}" />
    <meta property="og:locale:alternate" content="en_US" />
    <meta property="og:title" content="${escapeHtmlAttr(route.title)}" />
    <meta property="og:description" content="${escapeHtmlAttr(route.ogDescription)}" />
    <meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />
    <meta property="og:image" content="${escapeHtmlAttr(absoluteImageUrl)}" />
    <meta property="og:image:url" content="${escapeHtmlAttr(absoluteImageUrl)}" />
    <meta property="og:image:secure_url" content="${escapeHtmlAttr(absoluteImageUrl)}" />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${escapeHtmlAttr(route.imageAlt)}" />

    <!-- Twitter / X Social Card -->
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtmlAttr(route.title)}" />
    <meta name="twitter:description" content="${escapeHtmlAttr(route.ogDescription)}" />
    <meta name="twitter:image" content="${escapeHtmlAttr(absoluteImageUrl)}" />
    <meta name="twitter:image:alt" content="${escapeHtmlAttr(route.imageAlt)}" />

    <!-- Schema.org Structured Data -->
    <script type="application/ld+json">
${escapeJsonLd(jsonLdPayload)}
    </script>
    <!-- SEO:END -->`;

  const replaced = templateHtml.replace(/<!-- SEO:START -->[\s\S]*?<!-- SEO:END -->/, seoBlock);
  return {
    html: replaced,
    statusCode: route.isNotFound ? 404 : 200,
  };
}

export function renderSitemapXml(origin: string): string {
  const today = new Date().toISOString().split('T')[0];
  const entries = SEO_ROUTES.map((route) => {
    const loc = `${origin}${route.path === '/' ? '/' : route.path}`;
    const priority = route.path === '/' ? '1.0' : '0.8';
    return `  <url>
    <loc>${escapeHtmlAttr(loc)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>${priority}</priority>
  </url>`;
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>
`;
}

export function renderRobotsTxt(origin: string): string {
  return `User-agent: *
Allow: /
Disallow: /api/

Sitemap: ${origin}/sitemap.xml
`;
}
