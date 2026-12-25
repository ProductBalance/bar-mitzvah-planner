import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  MEMBER1_NAME: 'Jeff', MEMBER1_EMAIL: 'jeff@example.test', MEMBER1_PASSWORD: 'test-password-1',
  MEMBER2_NAME: 'Erin', MEMBER2_EMAIL: 'erin@example.test', MEMBER2_PASSWORD: 'test-password-2',
  SESSION_SECRET: 'x'.repeat(32), CRON_SECRET: 'c'.repeat(20),
});
for (const k of ['KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'RESEND_API_KEY', 'VERCEL']) delete process.env[k];
console.log = () => {};
const { resetMemory } = await import('../lib/store.js');
const { outbox } = await import('../lib/mail.js');
const { runReminders } = await import('../lib/remind.js');
const { buildDigest } = await import('../lib/digest.js');
const { noEmailDay, localHour, isDate } = await import('../lib/dates.js');
const api = Object.fromEntries(await Promise.all(['session', 'tasks', 'settings', 'remind'].map(async (n) => [n, (await import(`../api/${n}.js`)).default])));

const H = 'http://localhost';
async function call(name, method = 'GET', { data, cookie, query = '', headers = {} } = {}) {
  const r = await api[name].fetch(new Request(`${H}/api/${name}${query}`, { method, headers: { host: 'localhost', ...(data ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers }, body: data ? JSON.stringify(data) : undefined }));
  return { status: r.status, body: await r.json(), cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
}
const login = async (n = 1) => (await call('session', 'POST', { data: { email: `${n === 1 ? 'jeff' : 'erin'}@example.test`, password: `test-password-${n}` } })).cookie;
const all = async (cookie) => (await call('tasks', 'GET', { cookie })).body.tasks;
beforeEach(() => { resetMemory(); outbox.length = 0; });

test('nothing is readable or writable without signing in', async () => {
  for (const [n, m] of [['session', 'GET'], ['tasks', 'GET'], ['tasks', 'POST'], ['tasks', 'PATCH'], ['tasks', 'DELETE'], ['settings', 'PATCH'], ['settings', 'POST'], ['remind', 'GET']])
    assert.equal((await call(n, m, { data: m === 'GET' ? undefined : { title: 'x' } })).status, 401, `${m} ${n}`);
  assert.equal((await call('tasks', 'GET', { cookie: `bm_session=m1.${Date.now() + 1e9}.forged` })).status, 401);
});
test('sign in, wrong password, lockout after 10 tries', async () => {
  const c = await login();
  const s = await call('session', 'GET', { cookie: c });
  assert.equal(s.body.me, 'm1');
  assert.ok(!JSON.stringify(s.body).includes('password'));
  for (let i = 0; i < 10; i++) assert.equal((await call('session', 'POST', { data: { email: 'jeff@example.test', password: 'nope' } })).status, 401);
  assert.equal((await call('session', 'POST', { data: { email: 'jeff@example.test', password: 'test-password-1' } })).status, 429);
});
test('another site cannot post', async () => {
  assert.equal((await call('tasks', 'POST', { cookie: await login(), data: { title: 'x' }, headers: { origin: 'https://evil.example' } })).status, 403);
});
test('the 66 spreadsheet tasks load once', async () => {
  const c = await login();
  const lists = await Promise.all([all(c), all(c), all(c)]);
  for (const l of lists) assert.equal(l.length, 66);
  assert.equal(lists[0].filter((t) => t.status === 'done').length, 5);
  assert.ok(lists[0].every((t) => isDate(t.due) && t.title && t.phase >= 1 && t.phase <= 7));
});
test('add, edit, trash, restore, delete forever', async () => {
  const c = await login();
  await all(c);
  const { body: { task } } = await call('tasks', 'POST', { cookie: c, data: { title: '  Buy ice  ', due: '2027-05-20', owner: 'm2' } });
  assert.equal(task.title, 'Buy ice');
  const e = await call('tasks', 'PATCH', { cookie: c, data: { id: task.id, rev: task.rev, changes: { title: 'Buy lots of ice', status: 'done' } } });
  assert.equal(e.body.task.title, 'Buy lots of ice'); assert.ok(e.body.task.doneAt);
  assert.equal((await call('tasks', 'DELETE', { cookie: c, query: `?id=${task.id}&forever=1` })).status, 400);
  assert.ok((await call('tasks', 'DELETE', { cookie: c, query: `?id=${task.id}` })).body.task.deletedAt);
  assert.equal((await call('tasks', 'PATCH', { cookie: c, data: { id: task.id, action: 'restore' } })).body.task.deletedAt, '');
  await call('tasks', 'DELETE', { cookie: c, query: `?id=${task.id}` });
  assert.equal((await call('tasks', 'DELETE', { cookie: c, query: `?id=${task.id}&forever=1` })).status, 200);
  assert.equal((await all(c)).length, 66);
});
test('bad input is refused', async () => {
  const c = await login();
  for (const d of [{ title: ' ' }, { title: 'x', due: '2027-02-30' }, { title: 'x', owner: 'm9' }, { title: 'x', status: 'nope' }, { title: 'x', id: 'mine' }, { title: 'x', phase: 9 }, { title: 'x'.repeat(201) }])
    assert.equal((await call('tasks', 'POST', { cookie: c, data: d })).status, 400, JSON.stringify(d).slice(0, 60));
});
test('two people editing: different fields merge, the same field is not overwritten', async () => {
  const [j, e] = [await login(1), await login(2)];
  const t = (await all(j))[9];
  const patch = (cookie, changes) => call('tasks', 'PATCH', { cookie, data: { id: t.id, rev: t.rev, changes } });
  await Promise.all([patch(j, { owner: 'm1' }), patch(e, { notes: 'From Erin' })]);
  let now = (await all(j)).find((x) => x.id === t.id);
  assert.equal(now.owner, 'm1'); assert.equal(now.notes, 'From Erin');
  const clash = await patch(j, { notes: 'From Jeff' });
  assert.equal(clash.status, 409); assert.equal(clash.body.task.notes, 'From Erin');
});
test('comments: add, remove only your own', async () => {
  const [j, e] = [await login(1), await login(2)];
  const id = (await all(j))[0].id;
  const c = (await call('tasks', 'PATCH', { cookie: j, data: { id, action: 'comment', text: 'Called them' } })).body.task.comments[0];
  assert.equal(c.by, 'm1');
  assert.equal((await call('tasks', 'PATCH', { cookie: e, data: { id, action: 'uncomment', commentId: c.id } })).status, 403);
  assert.equal((await call('tasks', 'PATCH', { cookie: j, data: { id, action: 'uncomment', commentId: c.id } })).body.task.comments.length, 0);
});
test('since: unchanged until something is saved', async () => {
  const c = await login(); await all(c);
  const v = (await call('tasks', 'GET', { cookie: c })).body.version;
  assert.equal((await call('tasks', 'GET', { cookie: c, query: `?since=${v}` })).body.unchanged, true);
  await call('tasks', 'POST', { cookie: c, data: { title: 'New' } });
  assert.ok((await call('tasks', 'GET', { cookie: c, query: `?since=${v}` })).body.tasks);
});

const people = [{ id: 'm1', name: 'Jeff', email: 'j' }, { id: 'm2', name: 'Erin', email: 'e' }];
const on = { daily: true, weekly: true, overdue: true };
const mk = (o) => ({ id: o.title, status: 'todo', owner: '', due: '', phase: 1, deletedAt: '', ...o });
const digest = (tasks, today, prefs = on) => buildDigest({ tasks: tasks.map(mk), me: people[0], people, prefs, today, site: 'https://x.test' });

test('daily email: mine and unowned, 3 days ahead, not hers, not done', () => {
  const m = digest([
    { title: 'Today mine', owner: 'm1', due: '2027-01-05' }, { title: 'Soon both', owner: 'both', due: '2027-01-08' }, { title: 'Soon unowned', due: '2027-01-07' },
    { title: 'Too far', owner: 'm1', due: '2027-01-09' }, { title: 'Hers', owner: 'm2', due: '2027-01-05' }, { title: 'Finished', owner: 'm1', due: '2027-01-05', status: 'done' }, { title: 'Trashed', owner: 'm1', due: '2027-01-05', deletedAt: 'x' },
  ], '2027-01-05');
  for (const s of ['Today mine', 'Soon both', 'Soon unowned']) assert.ok(m.text.includes(s), s);
  for (const s of ['Too far', 'Hers', 'Finished', 'Trashed']) assert.ok(!m.text.includes(s), s);
  assert.equal(digest([{ title: 'Too far', owner: 'm1', due: '2027-02-01' }], '2027-01-05'), null);
});
test('her overdue task reaches me after 3 days', () => {
  const t = [{ title: 'Hers', owner: 'm2', due: '2027-01-04' }];
  assert.equal(digest(t, '2027-01-06'), null);
  assert.match(digest(t, '2027-01-07').text, /OVERDUE FOR ERIN/);
  assert.equal(digest(t, '2027-01-07', { ...on, overdue: false }), null);
});
test('Sunday email covers the week; task names cannot inject HTML', () => {
  const m = digest([{ title: '<img src=x>', owner: 'm1', due: '2027-01-08' }, { title: 'Hers', owner: 'm2', due: '2027-01-09' }], '2027-01-03');
  assert.match(m.subject, /week of/); assert.match(m.text, /ERIN THIS WEEK/); assert.match(m.text, /PROGRESS/);
  assert.ok(!m.html.includes('<img')); assert.ok(m.html.includes('&lt;img'));
});
test('7 AM in Israel in winter and summer; silent on Shabbat and yom tov; once a day', async () => {
  assert.equal(localHour(new Date('2027-01-05T05:10:00Z')), 7);
  assert.equal(localHour(new Date('2027-05-05T04:10:00Z')), 7);
  assert.ok(noEmailDay('2027-05-22') && noEmailDay('2027-04-22') && !noEmailDay('2027-05-21'));
  assert.ok((await runReminders(new Date('2027-01-05T04:10:00Z'))).skipped);
  assert.ok((await runReminders(new Date('2027-01-09T05:10:00Z'))).skipped);
  assert.deepEqual((await runReminders(new Date('2027-01-05T05:10:00Z'))).sent, ['m1', 'm2']);
  assert.deepEqual((await runReminders(new Date('2027-01-05T05:40:00Z'))).sent, []);
  assert.equal(outbox.length, 2);
});
test('a failed send is reported and can be retried', async () => {
  process.env.RESEND_API_KEY = 'k'; process.env.EMAIL_FROM = 'a@b.test';
  const real = globalThis.fetch; const err = console.error; console.error = () => {};
  globalThis.fetch = async () => new Response('bad domain', { status: 403 });
  assert.deepEqual((await runReminders(new Date('2027-01-05T05:10:00Z'))).failed, ['m1', 'm2']);
  globalThis.fetch = async () => new Response('{}');
  assert.deepEqual((await runReminders(new Date('2027-01-05T05:20:00Z'))).sent, ['m1', 'm2']);
  globalThis.fetch = real; console.error = err; delete process.env.RESEND_API_KEY; delete process.env.EMAIL_FROM;
});
test('settings are saved per person', async () => {
  const c = await login();
  assert.equal((await call('settings', 'PATCH', { cookie: c, data: { daily: false } })).body.prefs.daily, false);
  assert.equal((await call('session', 'GET', { cookie: await login(2) })).body.prefs.daily, true);
  assert.equal((await call('settings', 'PATCH', { cookie: c, data: { daily: 'no' } })).status, 400);
});
