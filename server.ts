import express from 'express';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import { initDB } from './server/db';
import { authRouter } from './server/routes/authRoutes';
import { teacherRouter } from './server/routes/teacherRoutes';
import { studentRouter } from './server/routes/studentRoutes';
import { commonRouter } from './server/routes/commonRoutes';
import { chatbotRouter } from './server/routes/chatbotRoutes';
import { superAdminRouter } from './server/routes/superAdminRoutes';
import {
  injectRouteSeoIntoHtml,
  renderRobotsTxt,
  renderSitemapXml,
  resolveRequestOrigin,
} from './server/seoMiddleware';

dotenv.config();

// Global process error guards
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});

async function startServer() {
  const app = express();
  const PORT = 3000;
  app.set('trust proxy', 1);

  // Initialize and seed database safely
  try {
    initDB();
  } catch (dbErr) {
    console.error('Database initialization warning:', dbErr);
  }

  // Force HTTPS on proxied production hosts (never break local localhost/127.0.0.1) & apply security headers
  app.use((req, res, next) => {
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    const hostname = hostHeader.split(':')[0].toLowerCase();
    const isLocal =
      !hostname ||
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '0.0.0.0' ||
      hostname.endsWith('.local');

    if (forwardedProto === 'http' && !isLocal && req.method === 'GET' && !req.path.startsWith('/api/health')) {
      res.redirect(301, `https://${hostHeader}${req.originalUrl}`);
      return;
    }

    if (forwardedProto === 'https' || req.secure) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');

    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      platform: 'Academiq Education Suite',
    });
  });

  // Google Search Console HTML verification files
  app.get('/google70976acfe481bbda.html', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.type('text/html; charset=utf-8').send('google-site-verification: google70976acfe481bbda.html');
  });

  app.get('/googleac5181451dced2dc.html', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.type('text/html; charset=utf-8').send('google-site-verification: googleac5181451dced2dc.html');
  });

  // Public SEO & Social Discovery files (always reflect the active canonical HTTPS origin)
  app.get(['/sitemap.xml', '/robots.txt'], (req, res) => {
    const origin = resolveRequestOrigin(req);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    if (req.path === '/sitemap.xml') {
      res.type('application/xml; charset=utf-8').send(renderSitemapXml(origin));
      return;
    }
    res.type('text/plain; charset=utf-8').send(renderRobotsTxt(origin));
  });

  // Public CORS & caching on social share images and brand icons for crawlers
  app.use(['/social-preview.jpg', '/social-teachers.jpg', '/social-students.jpg', '/social-tests.jpg', '/social-notes.jpg', '/social-community.jpg', '/logo.png', '/icon.svg'], (_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    next();
  });

  // API Routes
  app.use('/api/auth', authRouter);
  app.use('/api/chatbot', chatbotRouter);
  app.use('/api/super-admin', superAdminRouter);
  app.use('/api/teacher', teacherRouter);
  app.use('/api/student', studentRouter);
  app.use('/api', commonRouter);

  // 404 handler for unmatched API routes - guarantees API calls never fall through to Vite HTML
  app.all('/api/*', (req, res) => {
    res.status(404).json({ error: `API route not found: ${req.method} ${req.url}` });
  });

  // Global API error handler ensuring JSON responses
  app.use('/api', (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled API Error:', err);
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      res.status(413).json({
        error: 'Uploaded file is too large (max 50MB). Please upload smaller files or compress photos/PDFs.',
      });
      return;
    }
    res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
  });

  const isHtmlPageRequest = (req: express.Request) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;
    const p = req.path;
    if (
      p.startsWith('/api/') ||
      p.startsWith('/@') ||
      p.startsWith('/src/') ||
      p.startsWith('/node_modules/')
    ) {
      return false;
    }
    // Skip asset files with extensions other than .html
    const ext = path.extname(p).toLowerCase();
    if (ext && ext !== '.html') return false;
    return true;
  };

  // Vite integration in dev, Static serving in production
  if (process.env.NODE_ENV !== 'production') {
    const enableHmr = process.env.ENABLE_HMR === 'true' && process.env.DISABLE_HMR !== 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: enableHmr ? undefined : false,
      },
      appType: 'spa',
    });

    if (!enableHmr) {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const transformed = await vite.transformRequest('/@vite/client');
          if (!transformed?.code) {
            next();
            return;
          }
          const patchedCode = transformed.code.replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket connection disabled */'
          );
          res
            .status(200)
            .set({
              'Content-Type': 'application/javascript; charset=utf-8',
              'Cache-Control': 'no-cache',
            })
            .send(patchedCode);
        } catch {
          next();
        }
      });
    }

    app.use(async (req, res, next) => {
      if (!isHtmlPageRequest(req)) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const rawTemplate = fs.readFileSync(indexPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        const { html, statusCode } = injectRouteSeoIntoHtml(transformed, req);
        res.status(statusCode).set({
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
        });
        if (req.method === 'HEAD') {
          res.end();
        } else {
          res.send(html);
        }
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = fs.existsSync(path.join(process.cwd(), 'dist', 'index.html'))
      ? path.join(process.cwd(), 'dist')
      : path.join(__dirname);

    app.use(
      express.static(distPath, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      const indexPath = path.join(distPath, 'index.html');
      if (fs.existsSync(indexPath)) {
        const rawHtml = fs.readFileSync(indexPath, 'utf-8');
        const { html, statusCode } = injectRouteSeoIntoHtml(rawHtml, req);
        res.status(statusCode).set({
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
        });
        if (req.method === 'HEAD') {
          res.end();
        } else {
          res.send(html);
        }
      } else {
        res.status(200).send('Academiq application is starting. Please refresh in a moment.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Academiq Education Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});

