// Upstash Redis over its REST API, or an in-memory stand-in for local work and tests.
const url = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

const mem = globalThis.__bmStore ||= new Map();
export const resetMemory = () => mem.clear();

function memory([name, key, ...a]) {
  let e = mem.get(key);
  if (e?.exp && e.exp <= Date.now()) { mem.delete(key); e = undefined; }
  const hash = () => { if (!e) mem.set(key, (e = { v: {} })); return e.v; };
  switch (name) {
    case 'GET': return e ? e.v : null;
    case 'DEL': return mem.delete(key) ? 1 : 0;
    case 'INCR': if (!e) mem.set(key, (e = { v: '0' })); return Number((e.v = String(Number(e.v) + 1)));
    case 'EXPIRE': if (e) e.exp = Date.now() + a[0] * 1000; return e ? 1 : 0;
    case 'SET': {
      const [v, ...o] = a;
      if (o.includes('NX') && e) return null;
      const ex = o.indexOf('EX'); const px = o.indexOf('PX');
      const ms = ex >= 0 ? o[ex + 1] * 1000 : px >= 0 ? Number(o[px + 1]) : 0;
      mem.set(key, { v: String(v), exp: ms ? Date.now() + ms : 0 });
      return 'OK';
    }
    case 'HGET': return e?.v[a[0]] ?? null;
    case 'HGETALL': return e ? Object.entries(e.v).flat() : [];
    case 'HSET': for (let i = 0; i < a.length; i += 2) hash()[a[i]] = String(a[i + 1]); return a.length / 2;
    case 'HDEL': if (!e || !(a[0] in e.v)) return 0; delete e.v[a[0]]; return 1;
    default: throw new Error(`memory store: ${name} is not supported`);
  }
}

export async function redis(...cmd) {
  if (!url() || !token()) {
    if (process.env.VERCEL) throw new Error('The database is not connected. In Vercel, add Upstash for Redis under Storage, then redeploy.');
    return memory(cmd);
  }
  const r = await fetch(url(), {
    method: 'POST',
    headers: { authorization: `Bearer ${token()}`, 'content-type': 'application/json' },
    body: JSON.stringify(cmd.map(String)),
    signal: AbortSignal.timeout(8000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`Database error: ${j.error || r.status}`);
  return j.result;
}

export async function hgetall(key) {
  const f = (await redis('HGETALL', key)) || [];
  const o = {};
  for (let i = 0; i < f.length; i += 2) o[f[i]] = JSON.parse(f[i + 1]);
  return o;
}

// One writer at a time for a key, so two people saving at once can't lose an edit.
export async function withLock(name, fn) {
  const key = `bm:lock:${name}`;
  const mine = crypto.randomUUID();
  for (let i = 0; ; i++) {
    if (await redis('SET', key, mine, 'NX', 'PX', 10000)) break;
    if (i > 40) throw new Error('Someone else is saving this right now. Try again.');
    await new Promise((r) => setTimeout(r, 75));
  }
  try { return await fn(); } finally {
    if ((await redis('GET', key)) === mine) await redis('DEL', key);
  }
}
