// Local server: the same api/ files, an in-memory database, and emails printed here instead of sent.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const defaults = {
  MEMBER1_NAME: 'Jeff', MEMBER1_EMAIL: 'jeff@example.test', MEMBER1_PASSWORD: 'localhost-only-1',
  MEMBER2_NAME: 'Erin', MEMBER2_EMAIL: 'erin@example.test', MEMBER2_PASSWORD: 'localhost-only-2',
  SESSION_SECRET: 'local-development-secret-only', CRON_SECRET: 'local-cron-secret',
};
for (const [k, v] of Object.entries(defaults)) process.env[k] ||= v;
const types = { '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.js': 'text/javascript' };
const { headers: rules } = JSON.parse(await readFile(join(root, 'vercel.json'), 'utf8'));
const port = Number(process.env.PORT) || 3000;

createServer(async (q, s) => {
  try {
    const url = new URL(q.url, `http://${q.headers.host}`);
    for (const h of rules[0].headers) s.setHeader(h.key, h.value);
    const api = url.pathname.match(/^\/api\/([a-z]+)$/);
    if (api) {
      const mod = await import(pathToFileURL(join(root, 'api', `${api[1]}.js`)).href).catch(() => null);
      if (!mod) { s.writeHead(404).end(); return; }
      const chunks = []; for await (const c of q) chunks.push(c);
      const r = await mod.default.fetch(new Request(url, { method: q.method, headers: q.headers, body: ['GET', 'HEAD'].includes(q.method) ? undefined : Buffer.concat(chunks) }));
      s.writeHead(r.status, Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()));
      return;
    }
    const path = normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^(\.\.[/\\])+/, '');
    const file = await readFile(join(root, 'public', path));
    s.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(file);
  } catch { if (!s.headersSent) s.writeHead(404); s.end('Not found'); }
}).listen(port, () => console.log(`Planner: http://localhost:${port}\nSign in: jeff@example.test / localhost-only-1  or  erin@example.test / localhost-only-2\nTasks reset when you restart. Emails are printed here, not sent.`));
