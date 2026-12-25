// PATCH: which emails I get. POST: send me a test email now.
import { route, json, body, HttpError } from '../lib/http.js';
import { requireMember } from '../lib/auth.js';
import { setPrefs } from '../lib/prefs.js';
import { sendMail, siteUrl } from '../lib/mail.js';
import { redis } from '../lib/store.js';
import { today } from '../lib/dates.js';

export default route({
  PATCH: async (req) => { const m = requireMember(req); return json({ prefs: await setPrefs(m.id, await body(req)) }); },
  POST: async (req) => {
    const m = requireMember(req);
    const k = `bm:test:${today()}:${m.id}`;
    const n = Number(await redis('INCR', k));
    if (n === 1) await redis('EXPIRE', k, 90000);
    if (n > 5) throw new HttpError(429, "That's 5 test emails today. Try again tomorrow.");
    try {
      await sendMail({ to: m.email, key: crypto.randomUUID(), subject: 'Bar mitzvah planner: test email', text: `It works, ${m.name}. Reminders will come to this address.\n\n${siteUrl()}/`, html: '<p>It works. Reminders will come to this address.</p>' });
    } catch (e) {
      console.error(e);
      throw new HttpError(502, 'The test email could not be sent. The reason is in the Vercel logs.');
    }
    return json({ ok: true, to: m.email });
  },
});
