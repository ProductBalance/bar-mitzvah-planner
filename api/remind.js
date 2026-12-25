// Called by Vercel Cron, which sends CRON_SECRET by itself. See vercel.json.
import { route, json, HttpError } from '../lib/http.js';
import { same } from '../lib/auth.js';
import { runReminders } from '../lib/remind.js';

export default route({
  GET: async (req) => {
    const s = process.env.CRON_SECRET || '';
    if (s.length < 16 || !same(req.headers.get('authorization') || '', `Bearer ${s}`)) throw new HttpError(401, 'Not allowed.');
    const r = await runReminders();
    return json(r, r.failed?.length ? 500 : 200);
  },
});
