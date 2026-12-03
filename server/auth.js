// Single-password login. Enabled when AUTH_PASSWORD is set (always set it on Vercel; unset = open, for local use).
// Session = signed cookie "<expiryMs>.<hmac>"; the key derives from the password, so changing it logs every device out.
import crypto from 'node:crypto';
import { Router } from 'express';

const COOKIE = 'pcc_session';
const DAYS = 30;
const sha = (s) => crypto.createHash('sha256').update(s).digest();
const sign = (v) => crypto.createHmac('sha256', sha(`pcc-session:${process.env.AUTH_PASSWORD}`)).update(v).digest('base64url');
const same = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));

export const authRequired = () => !!process.env.AUTH_PASSWORD;
// Hosted without a password must never serve data.
const misconfigured = () => !!process.env.VERCEL && !process.env.AUTH_PASSWORD;

function readCookie(req) {
  const m = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : '';
}

export function isAuthed(req) {
  const [exp, sig] = readCookie(req).split('.');
  return !!(exp && sig && Number(exp) > Date.now() && same(sig, sign(exp)));
}

export function requireAuth(req, res, next) {
  if (misconfigured()) return res.status(503).json({ error: 'Server is missing AUTH_PASSWORD' });
  if (!authRequired() || isAuthed(req)) return next();
  res.status(401).json({ error: 'Login required' });
}

// ponytail: in-memory per-instance limiter (resets on cold start); use a Turso table if it needs to be strict.
const fails = new Map();
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60e3;

const r = Router();

r.get('/status', (req, res) => res.json({ required: authRequired() || misconfigured(), authed: !authRequired() || isAuthed(req), misconfigured: misconfigured() }));

r.post('/login', async (req, res) => {
  if (!authRequired()) return res.json({ ok: true });
  const rec = fails.get(req.ip);
  if (rec && rec.n >= MAX_FAILS && Date.now() < rec.until) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
  const pw = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!same(pw, process.env.AUTH_PASSWORD)) {
    const n = (rec && Date.now() < rec.until ? rec.n : 0) + 1;
    fails.set(req.ip, { n, until: Date.now() + LOCK_MS });
    await new Promise((ok) => setTimeout(ok, 600)); // slows guessing
    return res.status(401).json({ error: 'Wrong password' });
  }
  fails.delete(req.ip);
  const exp = String(Date.now() + DAYS * 864e5);
  const secure = req.secure ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${exp}.${sign(exp)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${DAYS * 86400}${secure}`);
  res.json({ ok: true });
});

r.post('/logout', (req, res) => {
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
  res.json({ ok: true });
});

export default r;
