import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadRoutesConfig() {
  const candidates = [
    path.join(process.cwd(), 'src', 'seo', 'routes.json'),
    path.join(__dirname, '..', 'src', 'seo', 'routes.json'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return JSON.parse(fs.readFileSync(candidate, 'utf-8'));
      }
    } catch {
      // Try next candidate
    }
  }
  return {
    siteName: 'Academiq',
    locale: 'en_IN',
    defaultPublicAppUrl: 'https://academiq.vercel.app',
    routes: [
      {
        path: '/',
        title: 'Academiq – School, Teacher & Student Learning Suite',
        description:
          'All-in-one school, teacher, and student platform for classes, daily attendance, study notes, CBT mock tests, marks, and offline-ready learning.',
        ogDescription:
          'Manage classes, attendance, study notes, CBT mock tests, and peer learning in one workspace.',
        keywords:
          'Academiq, school management system, teacher student portal, CBT mock test platform',
        imagePath: '/social-preview.jpg',
        imageAlt: 'Academiq – School, Teacher and Student Learning Suite',
        robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
        ogType: 'website',
      },
    ],
    notFound: {
      path: '/404',
      title: '404 – Page Not Found | Academiq',
      description:
        'The requested Academiq page could not be found. Return to the main learning portal.',
      ogDescription: 'Page not found on Academiq. Return to your school learning workspace.',
      keywords: 'Academiq, 404, page not found',
      imagePath: '/social-preview.jpg',
      imageAlt: 'Academiq – School, Teacher and Student Learning Suite',
      robots: 'noindex, follow',
      ogType: 'website',
      isNotFound: true,
    },
  };
}

function escapeHtmlAttr(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeJsonLd(obj) {
  return JSON.stringify(obj, null, 2).replace(/</g, '\\u003c');
}

function normalizeSeoPath(pathname) {
  const withoutQuery = String(pathname || '/').split('?')[0].split('#')[0];
  const trimmed = withoutQuery.replace(/\/+$/, '');
  if (!trimmed || trimmed === '/index.html') return '/';
  return trimmed.toLowerCase();
}

function resolveOriginFromReq(req, fallbackOrigin) {
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  if (!rawHost) {
    return String(fallbackOrigin || 'https://academiq.vercel.app').replace(/\/+$/, '');
  }
  const hostname = rawHost.split(':')[0].toLowerCase();
  const isLocal =
    !hostname ||
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0' ||
    hostname.endsWith('.local');
  const proto = isLocal
    ? String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim().toLowerCase()
    : 'https';
  return `${proto}://${rawHost}`;
}

async function loadIndexHtmlTemplate(origin) {
  const candidates = [
    path.join(process.cwd(), 'dist', 'index.html'),
    path.join(__dirname, '..', 'dist', 'index.html'),
    path.join(process.cwd(), 'index.html'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return fs.readFileSync(candidate, 'utf-8');
      }
    } catch {
      // Try next candidate
    }
  }
  const res = await fetch(`${origin}/index.html`);
  if (!res.ok) {
    throw new Error(`Unable to load HTML template (${res.status})`);
  }
  return await res.text();
}

function buildSeoBlock(config, route, origin, requestPath) {
  const canonicalUrl = route.isNotFound
    ? `${origin}${requestPath === '/' ? '/' : requestPath}`
    : `${origin}${route.path}`;
  const absoluteImageUrl = `${origin}${route.imagePath || '/social-preview.jpg'}`;
  const absoluteLogoUrl = `${origin}/logo.png`;
  const siteName = config.siteName || 'Academiq';
  const locale = config.locale || 'en_IN';

  const jsonLdPayload = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        '@id': `${origin}/#app`,
        name: siteName,
        url: origin,
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'All',
        description: route.description,
        image: absoluteImageUrl,
        screenshot: absoluteImageUrl,
        inLanguage: 'en-IN',
        publisher: {
          '@type': 'Organization',
          name: siteName,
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

  return `<!-- SEO:START -->
    <title>${escapeHtmlAttr(route.title)}</title>
    <meta name="description" content="${escapeHtmlAttr(route.description)}" />
    <meta name="keywords" content="${escapeHtmlAttr(route.keywords)}" />
    <meta name="robots" content="${escapeHtmlAttr(route.robots || 'index, follow')}" />
    <meta name="author" content="${escapeHtmlAttr(siteName)}" />
    <link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />
    <link rel="image_src" href="${escapeHtmlAttr(absoluteImageUrl)}" />

    <!-- Open Graph Metadata -->
    <meta property="og:type" content="${escapeHtmlAttr(route.ogType || 'website')}" />
    <meta property="og:site_name" content="${escapeHtmlAttr(siteName)}" />
    <meta property="og:locale" content="${escapeHtmlAttr(locale)}" />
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
}

export default async function handler(req, res) {
  const config = loadRoutesConfig();
  const origin = resolveOriginFromReq(req, config.defaultPublicAppUrl);

  const rawUrl = String(req.url || '/');
  const parsedUrl = new URL(rawUrl, origin);
  const seoFile = parsedUrl.searchParams.get('__seo_file');

  if (seoFile === 'robots') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.end(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`);
    return;
  }

  if (seoFile === 'sitemap') {
    const today = new Date().toISOString().split('T')[0];
    const entries = (config.routes || [])
      .map((route) => {
        const loc = `${origin}${route.path === '/' ? '/' : route.path}`;
        const priority = route.path === '/' ? '1.0' : '0.8';
        return `  <url>\n    <loc>${escapeHtmlAttr(loc)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>${priority}</priority>\n  </url>`;
      })
      .join('\n');
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`);
    return;
  }

  const queryPath = parsedUrl.searchParams.get('__seo_path');
  const rawPath = queryPath || parsedUrl.pathname || '/';
  const normalizedPath = normalizeSeoPath(rawPath);
  const matched = (config.routes || []).find((r) => r.path === normalizedPath);
  const route = matched || config.notFound;

  try {
    const templateHtml = await loadIndexHtmlTemplate(origin);
    const seoBlock = buildSeoBlock(config, route, origin, normalizedPath);
    const html = templateHtml.replace(/<!-- SEO:START -->[\s\S]*?<!-- SEO:END -->/, seoBlock);

    res.statusCode = route.isNotFound ? 404 : 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    res.end(html);
  } catch (err) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Unable to render Academiq page.');
  }
}
