export class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}
export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

export async function body(req) {
  if (!(req.headers.get('content-type') || '').startsWith('application/json')) throw new HttpError(415, 'Send JSON.');
  const t = await req.text();
  if (t.length > 40000) throw new HttpError(413, 'That is too long to save.');
  try {
    const v = JSON.parse(t);
    if (v && typeof v === 'object' && !Array.isArray(v)) return v;
  } catch { /* falls through */ }
  throw new HttpError(400, 'That request could not be read.');
}

// Wraps a map of method handlers: turns thrown errors into JSON and blocks other sites from posting.
export const route = (handlers) => ({
  async fetch(req) {
    try {
      const h = handlers[req.method];
      if (!h) throw new HttpError(405, 'Not allowed.');
      const origin = req.headers.get('origin');
      const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || new URL(req.url).host;
      if (req.method !== 'GET' && origin && new URL(origin).host !== host) throw new HttpError(403, 'Wrong site.');
      return await h(req);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, ...e.extra }, e.status);
      console.error(e);
      return json({ error: 'Something went wrong on the server. Try again.' }, 500);
    }
  },
});
