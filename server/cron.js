// Hosted scheduling: an external pinger (cron-job.org, or Vercel Cron) calls /api/cron/tick every minute with CRON_SECRET.
// Also: the polling endpoint open dashboard tabs use to receive browser reminders.
import crypto from 'node:crypto';
import { Router } from 'express';
import { db, bad } from './db.js';
import { tick } from './scheduler.js';
import { markTabOpen } from './notify.js';

const sha = (s) => crypto.createHash('sha256').update(s).digest();
const LOCK_MS = 50000; // a tick younger than this blocks overlapping pings

export const cron = Router();

cron.all('/tick', async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw bad('CRON_SECRET is not set', 503);
  const given = (req.get('authorization') || '').replace(/^Bearer\s+/i, '') || String(req.query.key || '');
  if (!crypto.timingSafeEqual(sha(given), sha(secret))) throw bad('Unauthorized', 401);
  const now = Date.now();
  const lock = await db.run("INSERT INTO settings(key, value) VALUES ('cron_lock', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value WHERE CAST(settings.value AS INTEGER) < ?", String(now), now - LOCK_MS);
  if (!lock.changes) return res.json({ ok: true, skipped: 'another tick ran in the last minute' });
  await tick();
  res.json({ ok: true });
});

/** Browser reminders for open tabs. No `since` = just report the current position (so a fresh tab shows no backlog). */
export const reminders = Router();

reminders.get('/', async (req, res) => {
  await markTabOpen();
  const max = (await db.get('SELECT COALESCE(MAX(id), 0) AS n FROM notification_log')).n;
  if (req.query.since === undefined) return res.json({ next: max, items: [] });
  const items = await db.all("SELECT id, task_id, reminder_key AS key, title, detail AS body FROM notification_log WHERE channel = 'browser' AND status = 'sent' AND id > ? ORDER BY id LIMIT 20", Number(req.query.since) || 0);
  res.json({ next: items.length === 20 ? items[19].id : max, items });
});
