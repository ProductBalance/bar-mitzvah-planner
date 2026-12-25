import { redis } from './store.js';
import { members } from './config.js';
import { listTasks } from './tasks.js';
import { allPrefs, DEFAULTS } from './prefs.js';
import { buildDigest } from './digest.js';
import { sendMail, siteUrl } from './mail.js';
import { localHour, noEmailDay, today } from './dates.js';

// Vercel calls this at 04:00 and 05:00 UTC. Only the one that lands at 7 AM in
// Israel sends, so the time stays right when the clocks change.
export async function runReminders(now = new Date()) {
  const day = today(now);
  if (localHour(now) !== 7) return { day, skipped: 'not 7 AM in Israel' };
  if (noEmailDay(day)) return { day, skipped: 'Shabbat or yom tov' };
  const people = members();
  const [tasks, prefs] = [await listTasks(), await allPrefs()];
  const sent = []; const failed = [];
  for (const me of people) {
    const mail = buildDigest({ tasks, me, people, prefs: { ...DEFAULTS, ...prefs[me.id] }, today: day, site: siteUrl() });
    if (!mail) continue;
    const key = `bm:sent:${day}:${me.id}`;
    if (!(await redis('SET', key, '1', 'NX', 'EX', 259200))) continue;
    try { await sendMail({ to: me.email, key: `reminder-${day}-${me.id}`, ...mail }); sent.push(me.id); }
    catch (e) { await redis('DEL', key); console.error(`Reminder for ${me.id} failed:`, e); failed.push(me.id); }
  }
  return { day, sent, failed };
}
