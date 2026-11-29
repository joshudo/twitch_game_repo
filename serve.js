// Tiny zero-dependency static server: `node serve.js` then open http://localhost:8080
// Also lets brand.html save every image straight into ./brand (PNG only, this computer only).
const http = require('http'), fs = require('fs'), path = require('path');
const root = __dirname, port = +process.env.PORT || 8080;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.md': 'text/markdown' };
const loopback = a => a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';

http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]);

  if (req.method === 'POST' && p.startsWith('/__save/')) {
    // /__save/name.png -> brand/name.png, /__save/voidfront/name.png -> brand/voidfront/name.png
    const parts = p.slice(8).split('/'), sub = parts.length === 2 && /^[a-z0-9-]+$/.test(parts[0]) ? parts[0] : '';
    const name = path.basename(p).replace(/[^a-z0-9._-]/gi, '');
    if (!loopback(req.socket.remoteAddress) || !name.endsWith('.png') || parts.length > 2 || (parts.length === 2 && !sub)) { res.writeHead(403); return res.end(); }
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > 15e6) req.destroy(); else chunks.push(c); });
    req.on('end', () => {
      const dir = path.join(root, 'brand', sub);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, name), Buffer.concat(chunks));
      res.writeHead(200); res.end('saved');
    });
    return;
  }

  // sprite-lab.html saves sprite sheets and the manifest here (this computer only)
  if (req.method === 'POST' && p.startsWith('/__sprites/')) {
    const name = p.slice(11);
    if (!loopback(req.socket.remoteAddress) || !(/^[a-z0-9_-]+.png$/.test(name) || name === 'manifest.js')) { res.writeHead(403); return res.end(); }
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > 40e6) req.destroy(); else chunks.push(c); });
    req.on('end', () => {
      fs.mkdirSync(path.join(root, 'sprites'), { recursive: true });
      fs.writeFileSync(path.join(root, 'sprites', name), Buffer.concat(chunks));
      res.writeHead(200); res.end('saved');
    });
    return;
  }

  const file = path.join(root, p === '/' ? 'index.html' : p);
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(port, () => console.log(`Blob Brawl + VOIDFRONT on http://localhost:${port}`));
