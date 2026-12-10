import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { securityHeadersMiddleware } from './middleware/authMiddleware.js';
import { authRouter } from './routes/auth.routes.js';
import { articlesRouter } from './routes/articles.routes.js';
import { aiRouter } from './routes/ai.routes.js';
import { counselingRouter } from './routes/counseling.routes.js';
import { specialistRouter } from './routes/specialist.routes.js';
import { adminRouter } from './routes/admin.routes.js';
import { pushRouter } from './routes/push.routes.js';

export function createMindCareApp(options?: { serveFrontendDist?: boolean }) {
  const app = express();

  app.use(securityHeadersMiddleware);
  app.use(
    cors({
      origin: true,
      credentials: false,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization']
    })
  );
  app.use(express.json({ limit: '1mb' }));

  const apiRouter = express.Router();
  apiRouter.use('/auth', authRouter);
  apiRouter.use('/articles', articlesRouter);
  apiRouter.use('/ai', aiRouter);
  apiRouter.use('/counseling', counselingRouter);
  apiRouter.use('/specialist', specialistRouter);
  apiRouter.use('/admin', adminRouter);
  apiRouter.use('/push', pushRouter);

  const configuredBase = (process.env.MINDCARE_BASE_PATH || '/mindcare').trim().replace(/\/+$/, '') || '/mindcare';

  // Mount under configured base path, /mindcare/api, /.netlify/functions/mindcare-api, and /api
  if (configuredBase !== '/mindcare') {
    app.use(`${configuredBase}/api`, apiRouter);
  }
  app.use('/mindcare/api', apiRouter);
  app.use('/.netlify/functions/mindcare-api', apiRouter);
  app.use('/api', apiRouter);

  if (options?.serveFrontendDist) {
    const cwd = process.cwd();
    const candidates = [
      path.resolve(cwd, 'dist'),
      path.resolve(cwd, 'mindcare/dist')
    ];
    const distDir = candidates.find((p) => fs.existsSync(path.join(p, 'index.html')));

    if (distDir) {
      const mountPaths = configuredBase === '/mindcare' ? ['/mindcare'] : [configuredBase, '/mindcare'];
      for (const base of mountPaths) {
        app.use(base, express.static(distDir));
        const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        app.get(new RegExp(`^${escaped}(\\/.*)?$`), (_req, res) => {
          res.sendFile(path.join(distDir, 'index.html'));
        });
      }
    }
  }

  return app;
}
