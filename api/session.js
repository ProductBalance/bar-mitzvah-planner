// GET: who am I. POST: sign in. DELETE: sign out.
import { route, json, body, HttpError } from '../lib/http.js';
import { checkLogin, clearCookie, requireMember, sessionCookie } from '../lib/auth.js';
import { EVENT, KEY_DATES, PHASES, publicMembers } from '../lib/config.js';
import { getPrefs } from '../lib/prefs.js';
import { redis } from '../lib/store.js';

const hello = async (m) => ({ me: m.id, email: m.email, members: publicMembers(), event: EVENT, phases: PHASES, keyDates: KEY_DATES, prefs: await getPrefs(m.id) });

export default route({
  GET: async (req) => json(await hello(requireMember(req))),
  POST: async (req) => {
    const { email, password } = await body(req);
    const ip = (req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
    const key = `bm:tries:${ip}`;
    const n = Number(await redis('INCR', key));
    if (n === 1) await redis('EXPIRE', key, 900);
    if (n > 10) throw new HttpError(429, 'Too many tries. Wait 15 minutes.');
    const m = checkLogin(email, password);
    if (!m) throw new HttpError(401, "That email and password don't match.");
    await redis('DEL', key);
    return json(await hello(m), 200, { 'set-cookie': sessionCookie(m) });
  },
  DELETE: async () => json({ ok: true }, 200, { 'set-cookie': clearCookie() }),
});
