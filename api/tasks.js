// GET: all tasks (or {unchanged} if nothing changed since ?since=). POST: add.
// PATCH: edit, restore or comment. DELETE: move to trash, or ?forever=1 from the trash.
import { route, json, body, HttpError } from '../lib/http.js';
import { requireMember } from '../lib/auth.js';
import * as T from '../lib/tasks.js';

export default route({
  GET: async (req) => {
    requireMember(req);
    const since = new URL(req.url).searchParams.get('since');
    const version = await T.version();
    if (since && version && Number(since) === version) return json({ unchanged: true, version });
    // The version is read first, so a save in between only causes one extra refresh.
    return json({ tasks: await T.listTasks(), version });
  },
  POST: async (req) => {
    const m = requireMember(req);
    return json({ task: await T.createTask(await body(req), m.id) }, 201);
  },
  PATCH: async (req) => {
    const m = requireMember(req);
    const { id, rev, changes, action, text, commentId } = await body(req);
    if (action === 'restore') return json({ task: await T.restoreTask(id) });
    if (action === 'comment') return json({ task: await T.addComment(id, text, m.id) });
    if (action === 'uncomment') return json({ task: await T.removeComment(id, commentId, m.id) });
    if (action || !changes || typeof changes !== 'object') throw new HttpError(400, 'Nothing to change.');
    return json({ task: await T.updateTask(id, rev, changes) });
  },
  DELETE: async (req) => {
    requireMember(req);
    const q = new URL(req.url).searchParams;
    if (q.get('forever') === '1') { await T.purgeTask(q.get('id')); return json({ ok: true }); }
    return json({ task: await T.trashTask(q.get('id')) });
  },
});
