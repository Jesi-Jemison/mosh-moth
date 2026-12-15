import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
const root = resolve(process.env.SERVE_DIST ? 'dist' : '.');
const portIndex = process.argv.indexOf('--port');
const port = Number(process.env.PORT || (portIndex >= 0 ? process.argv[portIndex + 1] : 3000));
const types = { '.html':'text/html', '.mjs':'text/javascript', '.css':'text/css', '.webp':'image/webp', '.json':'application/json' };
createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (path === '/api/bandcamp') { const { default: handler } = await import('../api/bandcamp.mjs'); return await handler(req,res); }
    if (path === '/api/v1/subscriptions') { const { default: handler } = await import('../api/v1/subscriptions.mjs'); return await handler(req,res); }
    if (path === '/api/v1/venues') { const { default: handler } = await import('../api/v1/venues.mjs'); return await handler(req,res); }
    if (path === '/api/events') { const { default: handler } = await import('../api/events.mjs'); return await handler(req,res); }
    if (path === '/api/setlists') { const { default: handler } = await import('../api/setlists.mjs'); return await handler(req,res); }
    if (path === '/') path = '/index.html';
    if (!process.env.SERVE_DIST && path.startsWith('/assets/')) path = '/public' + path;
    const target = resolve(root, '.' + path);
    if (!target.startsWith(root + sep)) throw new Error('Invalid path');
    const body = await readFile(target);
    res.writeHead(200, { 'Content-Type':types[extname(target)] || 'application/octet-stream', 'X-Content-Type-Options':'nosniff' });
    res.end(body);
  } catch { res.writeHead(404); res.end('Not found'); }
}).listen(port, '0.0.0.0', () => console.log('Mosh Moth on port ' + port));
