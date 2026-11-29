// Tiny zero-dependency static server: `node serve.js` then open http://localhost:8080
// Also lets brand.html save every image straight into ./brand (PNG only, this computer only).
const http = require('http'), fs = require('fs'), path = require('path');
const root = __dirname, port = +process.env.PORT || 8080;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.md': 'text/markdown' };
const loopback = a => a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';

http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]);

  if (req.method === 'POST' && p.startsWith('/__save/')) {
    const name = path.basename(p).replace(/[^a-z0-9._-]/gi, '');
    if (!loopback(req.socket.remoteAddress) || !name.endsWith('.png')) { res.writeHead(403); return res.end(); }
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > 15e6) req.destroy(); else chunks.push(c); });
    req.on('end', () => {
      fs.mkdirSync(path.join(root, 'brand'), { recursive: true });
      fs.writeFileSync(path.join(root, 'brand', name), Buffer.concat(chunks));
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
}).listen(port, () => console.log(`Blob Brawl on http://localhost:${port}`));
