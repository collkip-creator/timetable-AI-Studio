import express from 'express';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { handler } from './backend/index';
import { adminSessions, type RouteContext } from './backend/sdk';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ADMIN_EMAIL = (process.env.ADMIN_EMAILS || 'collkip@gmail.com').split(',')[0]?.trim() || 'collkip@gmail.com';

app.use(express.json({ limit: '2mb' }));

// Lightweight session endpoints for SuperAdmin web portal
app.get('/api/auth/session', (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const user = token ? adminSessions.get(token) ?? null : null;
  res.json({ user });
});

app.post('/api/auth/session', (_req, res) => {
  const token = randomBytes(24).toString('base64url');
  const user = { id: 'super-admin', email: ADMIN_EMAIL, name: 'Collkip Super Admin' };
  adminSessions.set(token, user);
  res.json({ token, user });
});

app.delete('/api/auth/session', (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  if (token) adminSessions.delete(token);
  res.json({ ok: true });
});

// Mount all routes exported from backend/index.ts
for (const [routeKey, middlewares] of Object.entries(handler)) {
  const spaceIdx = routeKey.indexOf(' ');
  if (spaceIdx === -1) continue;
  const method = routeKey.slice(0, spaceIdx).toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
  const path = routeKey.slice(spaceIdx + 1);

  if (typeof app[method] !== 'function') continue;

  app[method](path, async (req, res) => {
    const ctx: RouteContext = {
      params: req.params as Record<string, string>,
      query: req.query as Record<string, unknown>,
      body: req.body,
      headers: req.headers,
      user: null,
    };

    try {
      for (const fn of middlewares) {
        const result = await fn(ctx);
        if (result) {
          res.status(result.status).json(result.body);
          return;
        }
      }
      if (!res.headersSent) {
        res.status(204).end();
      }
    } catch (err) {
      console.error(`Route error [${routeKey}]:`, err);
      if (!res.headersSent) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Internal server error',
        });
      }
    }
  });
}

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = resolve(process.cwd(), 'dist');
    if (existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(resolve(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Collkip School Timetable System listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
