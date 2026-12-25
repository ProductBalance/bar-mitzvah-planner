import { hgetall, redis } from './store.js';
import { HttpError } from './http.js';
const KEYS = ['daily', 'weekly', 'overdue'];
export const DEFAULTS = { daily: true, weekly: true, overdue: true };
export const allPrefs = () => hgetall('bm:prefs');
export const getPrefs = async (id) => ({ ...DEFAULTS, ...(await allPrefs())[id] });
export async function setPrefs(id, input) {
  const next = await getPrefs(id);
  for (const [k, v] of Object.entries(input)) {
    if (!KEYS.includes(k) || typeof v !== 'boolean') throw new HttpError(400, 'Unknown setting.');
    next[k] = v;
  }
  await redis('HSET', 'bm:prefs', id, JSON.stringify(next));
  return next;
}
