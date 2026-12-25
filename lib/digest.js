// Builds the reminder emails. No sending here, so it is easy to test.
import { addDays, daysBetween, nice, weekday } from './dates.js';
import { EVENT, PHASES } from './config.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const byDue = (a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.title.localeCompare(b.title));

export function buildDigest({ tasks, me, people, prefs, today, site }) {
  const open = tasks.filter((t) => !t.deletedAt && t.status !== 'done' && t.due).sort(byDue);
  const mine = (t) => t.owner === me.id || t.owner === 'both';
  const none = (t) => !t.owner;
  const other = people.find((p) => p.id !== me.id);
  const late = (t) => t.due < today;
  const sections = [];
  const add = (title, list) => { if (list.length) sections.push({ title, list }); };

  if (prefs.overdue) {
    add('Overdue', open.filter((t) => late(t) && (mine(t) || none(t))));
    // The other person's overdue task shows up here after 3 days.
    if (other) add(`Overdue for ${other.name}`, open.filter((t) => t.owner === other.id && daysBetween(t.due, today) >= 3));
  }
  const weekly = weekday(today) === 0 && prefs.weekly;
  if (weekly) {
    const end = addDays(today, 6);
    const week = open.filter((t) => t.due >= today && t.due <= end);
    add('Yours this week', week.filter(mine));
    if (other) add(`${other.name} this week`, week.filter((t) => t.owner === other.id));
    add('Needs an owner, due in the next two weeks', open.filter((t) => none(t) && t.due >= today && t.due <= addDays(today, 13)));
  } else if (prefs.daily) {
    const soon = open.filter((t) => t.due >= today && t.due <= addDays(today, 3) && (mine(t) || none(t)));
    add('Due today', soon.filter((t) => t.due === today));
    add('Due in the next 3 days', soon.filter((t) => t.due > today));
  }
  if (!sections.length) return null;

  const live = tasks.filter((t) => !t.deletedAt);
  const progress = weekly
    ? PHASES.map((p) => { const l = live.filter((t) => t.phase === p.id); return { ...p, done: l.filter((t) => t.status === 'done').length, all: l.length }; }).filter((p) => p.all)
    : [];
  const left = daysBetween(today, EVENT.date);
  const count = sections.reduce((n, s) => n + s.list.length, 0);
  const lateCount = open.filter((t) => late(t) && (mine(t) || none(t))).length;
  const subject = weekly
    ? `Bar mitzvah: the week of ${nice(today)}`
    : `Bar mitzvah: ${count} ${count === 1 ? 'task' : 'tasks'}${prefs.overdue && lateCount ? `, ${lateCount} overdue` : ''}`;
  const lead = `Hi ${me.name}, ${left > 0 ? `${left} ${left === 1 ? 'day' : 'days'} to go.` : 'mazal tov! Here is what is left.'}`;
  const when = (t) => (late(t) ? `was due ${nice(t.due)}` : nice(t.due)) + (none(t) ? ', no owner yet' : t.owner === 'both' ? ', both of you' : '');
  const link = (t) => `${site}/#task-${t.id}`;

  const html = `<!doctype html><html><body style="margin:0;background:#efedf2;font-family:Arial,Helvetica,sans-serif;color:#1f1b26"><div style="max-width:560px;margin:0 auto;padding:24px 16px"><div style="background:#2b2633;color:#fff;padding:18px 20px;font-size:20px;font-weight:bold">${esc(EVENT.title)}</div><div style="background:#fff;padding:20px"><p style="margin:0 0 12px;font-size:16px">${esc(lead)}</p>${sections
    .map((s) => `<h2 style="font-size:16px;margin:20px 0 6px;color:${s.title.startsWith('Overdue') ? '#b3261e' : '#1f1b26'}">${esc(s.title)}</h2>${s.list
      .map((t) => `<div style="padding:9px 0;border-top:1px solid #e3e0e8"><a href="${esc(link(t))}" style="color:#0b6e70;font-size:16px;text-decoration:none">${esc(t.title)}</a><div style="font-size:14px;color:#5e5869">${esc(when(t))}</div></div>`).join('')}`)
    .join('')}${progress.length ? `<h2 style="font-size:16px;margin:24px 0 6px">Progress</h2>${progress.map((p) => `<div style="font-size:14px;padding:3px 0">${esc(p.name)}: ${p.done} of ${p.all} done</div>`).join('')}` : ''}<p style="margin:24px 0 0;font-size:14px"><a href="${esc(site)}/" style="color:#0b6e70">Open the planner</a>. You can change which emails you get under Settings.</p></div></div></body></html>`;

  const text = [lead, ...sections.map((s) => `${s.title.toUpperCase()}\n${s.list.map((t) => `* ${t.title} (${when(t)})\n  ${link(t)}`).join('\n')}`),
    ...(progress.length ? [`PROGRESS\n${progress.map((p) => `${p.name}: ${p.done} of ${p.all} done`).join('\n')}`] : []), `Open the planner: ${site}/`].join('\n\n');
  return { subject, html, text };
}
