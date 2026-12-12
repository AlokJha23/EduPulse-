import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import fs from 'fs';
import path from 'path';
import { defineConfig, Plugin } from 'vite';

const DEFAULT_FALLBACK_ORIGIN =
  'https://ais-pre-ttisyaukc7ozkiwa2gtkra-40782943949.asia-southeast1.run.app';

function resolveDeployOrigin(): string | null {
  const candidates = [
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_URL,
    process.env.CF_PAGES_URL,
    process.env.URL,
    process.env.DEPLOY_PRIME_URL,
    process.env.RENDER_EXTERNAL_URL,
    process.env.APP_URL,
    process.env.VITE_APP_URL,
  ];
  const raw = candidates.map((v) => (v || '').trim()).find(Boolean);
  if (!raw) return null;
  const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return withProto.replace(/\/+$/, '');
}

function escapeAttr(val: string): string {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderStaticRouteSeoBlock(config: any, route: any, origin: string): string {
  const canonicalUrl = route.isNotFound ? `${origin}/404` : `${origin}${route.path}`;
  const absoluteImageUrl = `${origin}${route.imagePath || '/social-preview.jpg'}`;
  const absoluteLogoUrl = `${origin}/logo.png`;
  const siteName = config.siteName || 'Academiq';
  const locale = config.locale || 'en_IN';

  const jsonLd = JSON.stringify(
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: siteName,
      url: canonicalUrl,
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'All',
      description: route.description,
      image: absoluteImageUrl,
      publisher: {
        '@type': 'Organization',
        name: siteName,
        url: origin,
        logo: { '@type': 'ImageObject', url: absoluteLogoUrl },
      },
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
    null,
    2
  ).replace(/</g, '\\u003c');

  return `<!-- SEO:START -->
    <title>${escapeAttr(route.title)}</title>
    <meta name="description" content="${escapeAttr(route.description)}" />
    <meta name="keywords" content="${escapeAttr(route.keywords)}" />
    <meta name="robots" content="${escapeAttr(route.robots || 'index, follow')}" />
    <meta name="author" content="${escapeAttr(siteName)}" />
    <link rel="canonical" href="${escapeAttr(canonicalUrl)}" />
    <link rel="image_src" href="${escapeAttr(absoluteImageUrl)}" />

    <!-- Open Graph Metadata -->
    <meta property="og:type" content="${escapeAttr(route.ogType || 'website')}" />
    <meta property="og:site_name" content="${escapeAttr(siteName)}" />
    <meta property="og:locale" content="${escapeAttr(locale)}" />
    <meta property="og:locale:alternate" content="en_US" />
    <meta property="og:title" content="${escapeAttr(route.title)}" />
    <meta property="og:description" content="${escapeAttr(route.ogDescription)}" />
    <meta property="og:url" content="${escapeAttr(canonicalUrl)}" />
    <meta property="og:image" content="${escapeAttr(absoluteImageUrl)}" />
    <meta property="og:image:url" content="${escapeAttr(absoluteImageUrl)}" />
    <meta property="og:image:secure_url" content="${escapeAttr(absoluteImageUrl)}" />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${escapeAttr(route.imageAlt)}" />

    <!-- Twitter / X Social Card -->
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeAttr(route.title)}" />
    <meta name="twitter:description" content="${escapeAttr(route.ogDescription)}" />
    <meta name="twitter:image" content="${escapeAttr(absoluteImageUrl)}" />
    <meta name="twitter:image:alt" content="${escapeAttr(route.imageAlt)}" />

    <!-- Schema.org Structured Data -->
    <script type="application/ld+json">
${jsonLd}
    </script>
    <!-- SEO:END -->`;
}

function seoDeployDomainPlugin(): Plugin {
  const targetOrigin = resolveDeployOrigin();
  const effectiveOrigin = targetOrigin || DEFAULT_FALLBACK_ORIGIN;

  return {
    name: 'academiq-seo-deploy-origin',
    transformIndexHtml(html) {
      if (!targetOrigin) return html;
      return html.split(DEFAULT_FALLBACK_ORIGIN).join(targetOrigin);
    },
    closeBundle() {
      if (targetOrigin) {
        for (const file of ['dist/sitemap.xml', 'dist/robots.txt']) {
          const abs = path.resolve(__dirname, file);
          if (fs.existsSync(abs)) {
            const content = fs.readFileSync(abs, 'utf-8');
            fs.writeFileSync(abs, content.split(DEFAULT_FALLBACK_ORIGIN).join(targetOrigin), 'utf-8');
          }
        }
      }

      // Pre-render per-route static HTML pages in dist/ for static hosts (Netlify, Cloudflare, GitHub Pages)
      const distIndexPath = path.resolve(__dirname, 'dist/index.html');
      const routesJsonPath = path.resolve(__dirname, 'src/seo/routes.json');
      if (fs.existsSync(distIndexPath) && fs.existsSync(routesJsonPath)) {
        const baseHtml = fs.readFileSync(distIndexPath, 'utf-8');
        const config = JSON.parse(fs.readFileSync(routesJsonPath, 'utf-8'));

        for (const route of config.routes || []) {
          if (!route.path || route.path === '/') continue;
          const slug = route.path.replace(/^\/+|\/+$/g, '');
          const routeDir = path.resolve(__dirname, 'dist', slug);
          fs.mkdirSync(routeDir, { recursive: true });
          const routeHtml = baseHtml.replace(
            /<!-- SEO:START -->[\s\S]*?<!-- SEO:END -->/,
            renderStaticRouteSeoBlock(config, route, effectiveOrigin)
          );
          fs.writeFileSync(path.join(routeDir, 'index.html'), routeHtml, 'utf-8');
        }

        if (config.notFound) {
          const notFoundHtml = baseHtml.replace(
            /<!-- SEO:START -->[\s\S]*?<!-- SEO:END -->/,
            renderStaticRouteSeoBlock(config, config.notFound, effectiveOrigin)
          );
          fs.writeFileSync(path.resolve(__dirname, 'dist/404.html'), notFoundHtml, 'utf-8');
        }
      }
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      seoDeployDomainPlugin(),
      VitePWA({
        registerType: 'autoUpdate',
        manifest: false,
        devOptions: {
          enabled: true,
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg,webmanifest}'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/google/,
            /^\/sitemap\.xml$/,
            /^\/robots\.txt$/,
          ],
          runtimeCaching: [
            {
              urlPattern: ({ request }) => request.destination === 'image',
              handler: 'CacheFirst',
              options: {
                cacheName: 'academiq-images-v1',
                expiration: { maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 30 },
              },
            },
          ],
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom'],
            'vendor-icons': ['lucide-react'],
            'vendor-pdf': ['jspdf'],
          },
        },
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      hmr: process.env.ENABLE_HMR === 'true' && process.env.DISABLE_HMR !== 'true',
      watch: process.env.ENABLE_HMR === 'true' && process.env.DISABLE_HMR !== 'true' ? {} : null,
    },
  };
});
