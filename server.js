const express = require('express');
const path = require('path');
const lookupFunction = require('./netlify/functions/lookup');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

let mindcareBackendPromise = null;
function loadMindcareBackend() {
  if (!mindcareBackendPromise) {
    mindcareBackendPromise = import('./mindcare/backend/dist/backend/src/netlifyHandler.js')
      .then((m) => m.default || null)
      .catch(() => null);
  }
  return mindcareBackendPromise;
}

// Forward MindCare API routes before root express.json() so body parsing & multer work identically to Netlify
app.use(async (req, res, next) => {
  if (
    !req.path.startsWith('/mindcare/api') &&
    !req.path.startsWith('/.netlify/functions/mindcare-api')
  ) {
    return next();
  }
  const subApp = await loadMindcareBackend();
  if (!subApp) {
    return res.status(503).json({ error: 'MindCare API chưa sẵn sàng.' });
  }
  return subApp(req, res, next);
});

app.use(express.json());

// Route Netlify function endpoint to Express handler
app.all('/.netlify/functions/lookup', async (req, res) => {
  try {
    const event = {
      httpMethod: req.method,
      headers: req.headers,
      queryStringParameters: req.query,
      body: typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {})
    };
    const result = await lookupFunction.handler(event);
    const statusCode = result.statusCode || 200;
    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) {
        res.setHeader(k, v);
      }
    }
    res.status(statusCode).send(result.body);
  } catch (err) {
    res.status(500).json({ error: err.message || 'Internal Server Error' });
  }
});

// Prevent static serving of server files, backend functions, and dotfiles
app.use((req, res, next) => {
  const normalized = path.posix.normalize(req.path);
  if (
    normalized.startsWith('/.') ||
    normalized.startsWith('/netlify') ||
    normalized.startsWith('/node_modules') ||
    normalized === '/server.js' ||
    normalized === '/package.json' ||
    normalized === '/package-lock.json' ||
    normalized === '/Dockerfile' ||
    normalized === '/firebase.json'
  ) {
    return res.status(404).send('Not Found');
  }
  next();
});

// Serve built MindCare SPA at /mindcare before root static fallback
const mindcareDistDir = path.join(__dirname, 'mindcare', 'dist');
app.use('/mindcare', express.static(mindcareDistDir, { index: 'index.html' }));
app.get(/^\/mindcare(?:\/.*)?$/, (req, res, next) => {
  res.sendFile(path.join(mindcareDistDir, 'index.html'), (err) => {
    if (err) next();
  });
});

// Serve static HTML/CSS/JS files with clean URL extension fallback
app.use(express.static(path.join(__dirname), {
  extensions: ['html'],
  index: 'index.html'
}));

app.listen(PORT, HOST, () => {
  console.log(`Server running at http://${HOST}:${PORT}`);
});
