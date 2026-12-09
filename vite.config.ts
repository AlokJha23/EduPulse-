import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig, Plugin } from 'vite';

const DEFAULT_FALLBACK_ORIGIN =
  'https://ais-pre-ttisyaukc7ozkiwa2gtkra-40782943949.asia-southeast1.run.app';

function resolveDeployOrigin(): string | null {
  const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const vercelUrl = process.env.VERCEL_URL?.trim();
  const appUrl = (process.env.APP_URL || process.env.VITE_APP_URL || '').trim();
  const raw = vercelProd || vercelUrl || appUrl;
  if (!raw) return null;
  const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return withProto.replace(/\/+$/, '');
}

function seoDeployDomainPlugin(): Plugin {
  const targetOrigin = resolveDeployOrigin();
  return {
    name: 'academiq-seo-deploy-origin',
    transformIndexHtml(html) {
      if (!targetOrigin) return html;
      return html.split(DEFAULT_FALLBACK_ORIGIN).join(targetOrigin);
    },
    closeBundle() {
      if (!targetOrigin) return;
      for (const file of ['dist/sitemap.xml', 'dist/robots.txt']) {
        const abs = path.resolve(__dirname, file);
        if (fs.existsSync(abs)) {
          const content = fs.readFileSync(abs, 'utf-8');
          fs.writeFileSync(abs, content.split(DEFAULT_FALLBACK_ORIGIN).join(targetOrigin), 'utf-8');
        }
      }
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), seoDeployDomainPlugin()],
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
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
