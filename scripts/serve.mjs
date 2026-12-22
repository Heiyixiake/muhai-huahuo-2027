// 零依赖静态服务器，用于本地预览 site/ 目录。
// 用法: node scripts/serve.mjs [--port 4173]
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
const argPort = process.argv.indexOf('--port');
const PORT = Number(argPort > -1 ? process.argv[argPort + 1] : process.env.PORT || 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.hdr': 'application/octet-stream',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.wasm': 'application/wasm',
  '.bin': 'application/octet-stream',
  '.basis': 'application/octet-stream',
  '.ktx2': 'image/ktx2',
  '.exr': 'application/octet-stream',
};

const DIAG_PAGE = `<!doctype html><meta charset="utf-8">
<body style="background:#1b1220;color:#ffd9e8;font:16px/1.7 system-ui;padding:40px">
<h1>site/index.html 不存在</h1>
<p>服务器已启动，但还没有拉取线上资源。请在项目目录执行：</p>
<pre style="background:#2a1a30;padding:16px;border-radius:8px">node scripts/mirror.mjs</pre>
<p>成功后再刷新本页。</p>
</body>`;

const server = createServer(async (req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  let filePath = join(ROOT, normalize(urlPath).replace(/^(\.\.[/\\])+/, ''));

  try {
    const info = await stat(filePath);
    if (info.isDirectory()) filePath = join(filePath, 'index.html');
  } catch {
    filePath = join(ROOT, 'index.html');
  }

  try {
    const data = await readFile(filePath);
    const type = MIME[extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
    res.end(data);
    console.log(`200 ${urlPath}  (${(data.length / 1024).toFixed(1)} KB)`);
  } catch {
    const missingShell = filePath.endsWith('index.html');
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(missingShell ? DIAG_PAGE : '404 Not Found');
    console.log(`404 ${urlPath}  -> ${filePath}`);
  }
});

server.on('error', (err) => {
  console.error(`\n[ERROR] ${err.code === 'EADDRINUSE' ? `Port ${PORT} is busy. Try: node scripts/serve.mjs --port 5180` : err.message}`);
  process.exit(1);
});

server.listen(PORT, () => {
  console.log(`Preview: http://localhost:${PORT}`);
  console.log(`Site root: ${ROOT}`);
  console.log('Keep this window open. Closing it stops the server.\n');
});
