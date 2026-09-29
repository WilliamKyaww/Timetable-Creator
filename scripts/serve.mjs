// Minimal zero-dependency static file server for local development.
// Usage: npm start                          (serves on http://localhost:5173)
//        PORT=8080 npm start                (custom port)
//        node scripts/serve.mjs --open      (also opens the browser; used by "Start Termwise.bat")
// Set BROWSER=none to skip opening the browser even with --open.

import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PORT = Number(process.env.PORT) || 5173;
const APP_URL = `http://localhost:${PORT}`;
const OPEN = process.argv.includes('--open') && process.env.BROWSER !== 'none';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

async function resolveFile(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  const filePath = normalize(join(ROOT, decoded));
  // Refuse anything that escapes the project root.
  if (filePath !== ROOT && !filePath.startsWith(ROOT + sep)) return null;
  try {
    const info = await stat(filePath);
    if (info.isDirectory()) return resolveFile(join(decoded, 'index.html'));
    return filePath;
  } catch {
    return null;
  }
}

const server = createServer(async (req, res) => {
  const filePath = await resolveFile(req.url || '/');
  if (!filePath) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  try {
    const body = await readFile(filePath);
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(body);
  } catch (error) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`Server error: ${error.message}`);
  }
});

function openBrowser(url) {
  const [command, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', url]]
    : process.platform === 'darwin' ? ['open', [url]]
      : ['xdg-open', [url]];
  const child = spawn(command, args, { stdio: 'ignore', windowsHide: true });
  child.on('error', () => console.log(`Open ${url} in your browser.`));
  child.unref();
}

async function isTermwiseRunning(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
    return (await response.text()).includes('<title>Termwise</title>');
  } catch {
    return false;
  }
}

server.on('error', async (error) => {
  if (error.code !== 'EADDRINUSE') throw error;
  if (await isTermwiseRunning(APP_URL)) {
    console.log(`Termwise is already running at ${APP_URL}`);
    if (OPEN) openBrowser(APP_URL);
    return;
  }
  console.error(`Port ${PORT} is being used by another program.`);
  console.error('Close that program and try again, or choose another port by setting PORT (e.g. 8080).');
  process.exitCode = 1;
});

server.listen(PORT, () => {
  console.log(`Termwise running at ${APP_URL}`);
  console.log('Keep this window open while you use Termwise. Close it or press Ctrl+C to stop.');
  if (OPEN) openBrowser(APP_URL);
});
