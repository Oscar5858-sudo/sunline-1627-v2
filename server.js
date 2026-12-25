import express from 'express';
import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

// Safe static mounts — expose only frontend assets & vendored ESM modules
app.use('/data', express.static(path.join(__dirname, 'data'), { dotfiles: 'ignore' }));
app.use('/assets', express.static(path.join(__dirname, 'assets'), { dotfiles: 'ignore', maxAge: '1d' }));
app.use('/vendor/three/build', express.static(path.join(__dirname, 'node_modules/three/build'), { maxAge: '1d' }));
app.use('/vendor/three/examples/jsm', express.static(path.join(__dirname, 'node_modules/three/examples/jsm'), { maxAge: '1d' }));
app.use('/vendor/gsap', express.static(path.join(__dirname, 'node_modules/gsap'), { maxAge: '1d' }));

function escapeAttr(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const PUBLIC_FILES = {
  '/styles.css': ['styles.css', 'text/css'],
  '/app.js': ['app.js', 'application/javascript'],
  '/scene.js': ['scene.js', 'application/javascript'],
  '/political-globe.js': ['political-globe.js', 'application/javascript'],
  '/prism.js': ['prism.js', 'application/javascript'],
  '/og.png': ['og.png', 'image/png']
};

async function serveIndexWithOg(req, res) {
  try {
    let html = await readFile(path.join(__dirname, 'index.html'), 'utf8');
    const storyId = typeof req.query.story === 'string' ? req.query.story.trim() : '';
    if (storyId && /^(s|a)-[a-z0-9-]{4,32}$/i.test(storyId)) {
      try {
        const isArchive = storyId.startsWith('a-');
        const targetFile = isArchive ? 'archive.json' : 'stories.json';
        const data = JSON.parse(await readFile(path.join(__dirname, 'data', targetFile), 'utf8'));
        const story = Array.isArray(data.stories) ? data.stories.find((s) => s.id === storyId) : null;
        if (story) {
          const title = escapeAttr(`${story.title} — SUNLINE`);
          const desc = escapeAttr((story.summary || `Verified good news from ${story.source}.`).slice(0, 180));
          html = html
            .replace(/<title>[\s\S]*?<\/title>/i, `<title>${title}</title>`)
            .replace(/(<meta property="og:title" content=")[^"]*(")/i, `$1${title}$2`)
            .replace(/(<meta name="twitter:title" content=")[^"]*(")/i, `$1${title}$2`)
            .replace(/(<meta property="og:description" content=")[^"]*(")/i, `$1${desc}$2`)
            .replace(/(<meta name="twitter:description" content=")[^"]*(")/i, `$1${desc}$2`);
          if (story.image && /^https?:\/\//i.test(story.image)) {
            const img = escapeAttr(story.image);
            html = html
              .replace(/(<meta property="og:image" content=")[^"]*(")/i, `$1${img}$2`)
              .replace(/(<meta name="twitter:image" content=")[^"]*(")/i, `$1${img}$2`);
          }
        }
      } catch {
        // Fallback smoothly to default homepage OG tags
      }
    }
    res.type('text/html').send(html);
  } catch {
    res.status(500).end();
  }
}

app.get('/', serveIndexWithOg);
app.get('/index.html', serveIndexWithOg);

for (const [route, [file, mime]] of Object.entries(PUBLIC_FILES)) {
  app.get(route, (_req, res) => {
    res.type(mime).sendFile(path.join(__dirname, file), (err) => {
      if (err && !res.headersSent) res.status(404).end();
    });
  });
}

// Single-flight, cooldown-guarded live RSS refresh endpoint
let refreshing = false;
let lastRefreshAt = 0;
const REFRESH_COOLDOWN_MS = 15000;

app.post('/api/refresh', async (_req, res) => {
  const now = Date.now();
  if (refreshing) {
    return res.status(429).json({ ok: false, error: 'Refresh already in progress' });
  }
  if (now - lastRefreshAt < REFRESH_COOLDOWN_MS) {
    return res.status(429).json({ ok: false, error: 'Please wait a moment before refreshing again' });
  }
  refreshing = true;
  lastRefreshAt = now;
  try {
    const scriptPath = path.join(__dirname, 'scripts', 'fetch-stories.mjs');
    await execFileAsync(process.execPath, [scriptPath], { cwd: __dirname, timeout: 45000 });
    return res.json({ ok: true, refreshedAt: new Date().toISOString() });
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Feed refresh failed' });
  } finally {
    refreshing = false;
  }
});

app.listen(PORT, HOST, () => {
  console.log(`SUNLINE listening on http://${HOST}:${PORT}`);
});
