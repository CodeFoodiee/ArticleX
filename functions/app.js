const express = require('express');
const cors = require('cors');
const authRoutes = require('./routes/auth');
const articleRoutes = require('./routes/articles');
const app = express();

app.disable('x-powered-by');
const project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
const origins = new Set((process.env.ARTICLE_X_ALLOWED_ORIGINS || '')
  .split(',').map(value => value.trim()).filter(Boolean));
if (project) {
  origins.add(`https://${project}.web.app`);
  origins.add(`https://${project}.firebaseapp.com`);
}
if (process.env.FUNCTIONS_EMULATOR === 'true') {
  for (const host of ['localhost', '127.0.0.1']) {
    for (const port of [5000, 5002, 5500]) origins.add(`http://${host}:${port}`);
  }
}
app.use((req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
// Same-origin API requests do not require CORS. Only approved origins receive CORS headers.
app.use(cors({ origin: (origin, callback) => callback(null, !!origin && origins.has(origin)),
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'] }));
app.use(express.json({ limit: '4mb' }));
app.use('/api/auth', authRoutes);
app.use('/api/articles', articleRoutes);
app.get('/api/health', (_, res) => res.json({ status: 'ok', ts: Date.now() }));
app.use((req, res) => res.status(404).json({ message: 'Route not found' }));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.type === 'entity.too.large') return res.status(413).json({ message: 'Request too large' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid JSON' });
  if (err.status === 415) return res.status(415).json({ message: 'Unsupported request encoding' });
  console.error('API error:', err.code || err.name || 'unknown');
  return res.status(500).json({ message: 'Internal server error' });
});
module.exports = app;
