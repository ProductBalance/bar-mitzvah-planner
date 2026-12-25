import { redis, hgetall, withLock } from './store.js';
import { HttpError } from './http.js';
import { STATUSES, PHASES } from './config.js';
import { isDate } from './dates.js';
import { SEED } from './seed.js';

const TASKS = 'bm:tasks';
const VERSION = 'bm:version';
const OWNERS = ['', 'm1', 'm2', 'both'];

const text = (max, label, required) => (v) => {
  if (typeof v !== 'string') throw new HttpError(400, `${label} must be text.`);
  const t = v.trim();
  if (required && !t) throw new HttpError(400, `${label} can't be empty.`);
  if (t.length > max) throw new HttpError(400, `${label} is too long (${max} characters at most).`);
  return t;
};
const oneOf = (list, label) => (v) => {
  if (!list.includes(v)) throw new HttpError(400, `${label} isn't one of the choices.`);
  return v;
};
const FIELDS = {
  title: text(200, 'The task name', true),
  due: (v) => { if (v !== '' && !isDate(v)) throw new HttpError(400, "That due date isn't a real date."); return v; },
  status: oneOf(STATUSES, 'The status'),
  owner: oneOf(OWNERS, 'The owner'),
  category: text(40, 'The category'),
  phase: oneOf(PHASES.map((p) => p.id), 'The phase'),
  notes: text(4000, 'The notes'),
  // For the vendor pages that come later. Off by default.
  vendor: text(80, 'The vendor'),
  vendorShare: (v) => { if (typeof v !== 'boolean') throw new HttpError(400, 'Sharing is on or off.'); return v; },
  vendorNote: text(2000, 'The note for the vendor'),
};
const BLANK = { title: '', due: '', status: 'todo', owner: '', category: '', phase: 1, notes: '', vendor: '', vendorShare: false, vendorNote: '' };

function clean(input) {
  const out = {};
  for (const [k, v] of Object.entries(input || {})) {
    if (!Object.hasOwn(FIELDS, k)) throw new HttpError(400, `Unknown field: ${k}`);
    out[k] = FIELDS[k](v);
  }
  return out;
}
const save = async (t) => { await redis('HSET', TASKS, t.id, JSON.stringify(t)); await redis('INCR', VERSION); return t; };
const load = async (id) => {
  const raw = await redis('HGET', TASKS, String(id || ''));
  if (!raw) throw new HttpError(404, 'That task no longer exists.');
  return JSON.parse(raw);
};
// Loads a task, changes it and saves it, one writer at a time.
const change = (id, fn) => withLock(String(id), async () => { const t = await load(id); await fn(t); t.rev += 1; return save(t); });

export const version = async () => Number(await redis('GET', VERSION)) || 0;

export async function seedOnce() {
  if (await redis('GET', 'bm:seeded')) return;
  await withLock('seed', async () => {
    if (await redis('GET', 'bm:seeded')) return;
    const at = new Date().toISOString();
    const rows = SEED.map((s, i) => ({ ...BLANK, ...s, id: `s${String(i + 1).padStart(2, '0')}`, rev: 1, fieldRev: {}, comments: [], createdAt: at, createdBy: '', doneAt: '', deletedAt: '' }));
    await redis('HSET', TASKS, ...rows.flatMap((t) => [t.id, JSON.stringify(t)]));
    await redis('INCR', VERSION);
    await redis('SET', 'bm:seeded', at);
  });
}
export async function listTasks() {
  await seedOnce();
  return Object.values(await hgetall(TASKS));
}
export async function createTask(input, by) {
  const c = clean(input);
  if (!c.title) throw new HttpError(400, "The task name can't be empty.");
  const at = new Date().toISOString();
  return save({ ...BLANK, ...c, id: crypto.randomUUID(), rev: 1, fieldRev: {}, comments: [], createdAt: at, createdBy: by, doneAt: c.status === 'done' ? at : '', deletedAt: '' });
}
// `rev` is the version the person was looking at. If the other person changed the
// same field since then, nothing is saved and the page shows both versions.
export const updateTask = (id, rev, input) => {
  const c = clean(input);
  return change(id, (t) => {
    if (t.deletedAt) throw new HttpError(409, 'That task is in the trash. Restore it first.', { task: t });
    const clash = Object.keys(c).filter((k) => (t.fieldRev[k] || 0) > Number(rev || 0) && t[k] !== c[k]);
    if (clash.length) throw new HttpError(409, 'The other person just changed this too. Their version is shown now.', { task: t, clash });
    if (c.status && c.status !== t.status) t.doneAt = c.status === 'done' ? new Date().toISOString() : '';
    for (const k of Object.keys(c)) if (t[k] !== c[k]) { t[k] = c[k]; t.fieldRev[k] = t.rev + 1; }
  });
};
export const trashTask = (id) => change(id, (t) => { t.deletedAt = new Date().toISOString(); });
export const restoreTask = (id) => change(id, (t) => { t.deletedAt = ''; });
export const purgeTask = (id) => withLock(String(id), async () => {
  const t = await load(id);
  if (!t.deletedAt) throw new HttpError(400, 'Move it to the trash first.');
  await redis('HDEL', TASKS, t.id);
  await redis('INCR', VERSION);
});
const comment = text(1000, 'The comment', true);
export const addComment = (id, value, by) => {
  const body = comment(value);
  return change(id, (t) => {
    if (t.comments.length >= 100) throw new HttpError(400, 'This task has 100 comments, which is the most it can hold.');
    t.comments.push({ id: crypto.randomUUID(), by, at: new Date().toISOString(), text: body });
  });
};
export const removeComment = (id, cid, by) => change(id, (t) => {
  const c = t.comments.find((x) => x.id === cid);
  if (c && c.by !== by) throw new HttpError(403, 'You can only remove your own comments.');
  t.comments = t.comments.filter((x) => x.id !== cid);
});
