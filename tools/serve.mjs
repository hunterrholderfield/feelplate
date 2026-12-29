// A small local web server for working on Feelplate. It has no use in production.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };
const root = new URL('../', import.meta.url);
const port = Number(process.env.PORT) || 8080;
createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url, 'http://localhost');
    const file = new URL(`.${pathname.endsWith('/') ? `${pathname}index.html` : pathname}`, root);
    if (!file.href.startsWith(root.href)) throw new Error('outside');
    const body = await readFile(file);
    response.writeHead(200, { 'content-type': types[extname(file.pathname)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    response.end(body);
  } catch {
    response.writeHead(404).end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`Feelplate is at http://localhost:${port}`));
