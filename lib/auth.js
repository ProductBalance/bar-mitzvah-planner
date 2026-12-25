// Email and password for two people. The session is a signed, HttpOnly cookie.
import { createHmac, createHash, timingSafeEqual } from 'node:crypto';
import { members } from './config.js';
import { HttpError } from './http.js';

const COOKIE = 'bm_session';
const DAYS = 90;
const sha = (s) => createHash('sha256').update(s).digest();
export const same = (a, b) => timingSafeEqual(sha(String(a)), sha(String(b)));

function secret() {
  const s = process.env.SESSION_SECRET || '';
  if (s.length < 24) throw new Error('SESSION_SECRET is missing or shorter than 24 characters.');
  return s;
}
// The password is part of the signature, so changing it signs that person out everywhere.
const sign = (m, exp) => createHmac('sha256', secret()).update(`${m.id}.${exp}.${m.email}.${m.password}`).digest('base64url');

const cookie = (v, age) =>
  `${COOKIE}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${process.env.VERCEL ? '; Secure' : ''}`;

export function checkLogin(email, password) {
  const m = members().find((x) => x.email === String(email || '').trim().toLowerCase());
  if (m && m.password.length < 12) throw new Error(`The password for ${m.id} is missing or shorter than 12 characters.`);
  const ok = same(password || '', m ? m.password : 'no such person');
  return m && ok ? m : null;
}
export function sessionCookie(m, now = Date.now()) {
  const exp = now + DAYS * 864e5;
  return cookie(`${m.id}.${exp}.${sign(m, exp)}`, DAYS * 86400);
}
export const clearCookie = () => cookie('', 0);

export function currentMember(req) {
  const raw = (req.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`));
  const [id, exp, sig] = (raw || '').slice(COOKIE.length + 1).split('.');
  const m = members().find((x) => x.id === id);
  if (!m || !sig || !(Number(exp) > Date.now()) || !same(sig, sign(m, exp))) return null;
  return m;
}
export function requireMember(req) {
  const m = currentMember(req);
  if (!m) throw new HttpError(401, 'Please sign in.');
  return m;
}
