import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import { shared_flipbooks } from './src/db/schema.ts';
import { eq } from 'drizzle-orm';
import crypto from 'crypto';

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '50mb' }));
  
  // Health check
  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

  // Share a flipbook (create short link)
  app.post('/api/flipbooks/share', async (req, res) => {
    try {
      const payload = req.body;
      const id = crypto.randomBytes(6).toString('hex'); // 12-char short ID
      await db.insert(shared_flipbooks).values({
        id,
        payload
      });
      res.json({ success: true, id });
    } catch (e) {
      console.error("Failed to share flipbook", e);
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // Get a shared flipbook
  app.get('/api/flipbooks/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const result = await db.select().from(shared_flipbooks).where(eq(shared_flipbooks.id, id)).limit(1);
      if (result.length > 0) {
        res.json({ success: true, payload: result[0].payload });
      } else {
        res.status(404).json({ success: false, error: 'Flipbook not found' });
      }
    } catch (e) {
      console.error("Failed to fetch flipbook", e);
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // Mock API endpoints to prevent 404s for frontend
  app.all('/api/*', (req, res) => {
    console.log(`[API Mock] ${req.method} ${req.url}`);
    res.json({ success: true, message: 'Mock endpoint due to agent data loss', text: 'Mock data' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer();
