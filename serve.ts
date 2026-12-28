// Plays the game locally: `node serve.ts`, then open http://127.0.0.1:4173
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webp': 'image/webp',
};

export function serveGame(port: number) {
  const root = join(import.meta.dirname, 'game');
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
    const file = normalize(join(root, path === '/' ? 'index.html' : path));
    if (!file.startsWith(root + sep) || !statSync(file, { throwIfNoEntry: false })?.isFile()) {
      response.writeHead(404).end('Not found');
      return;
    }
    response.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    createReadStream(file).pipe(response);
  });
  return new Promise<typeof server>((ready) => server.listen(port, '127.0.0.1', () => ready(server)));
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 4173);
  await serveGame(port);
  console.log(`Neon Pup Dash: http://127.0.0.1:${port}`);
}
