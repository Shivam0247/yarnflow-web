/**
 * Stops password guessing on the ERP sign-in: after 5 wrong passwords for one email in 15 minutes, that email waits
 * 15 minutes; one address (IP) gets at most 30 wrong tries in 15 minutes across all emails. A right password clears the
 * email's count. Kept in memory: the server runs as one process, and a restart only forgets the counts.
 */
import { AppError } from '../lib/errors.js';

const WINDOW_MS = 15 * 60_000;
const PER_EMAIL = 5;
const PER_IP = 30;
type Hits = { n: number; first: number };
const byEmail = new Map<string, Hits>();
const byIp = new Map<string, Hits>();

function over(m: Map<string, Hits>, key: string, max: number, now: number) {
  const h = m.get(key);
  if (!h) return 0;
  if (now - h.first > WINDOW_MS) { m.delete(key); return 0; }
  return h.n >= max ? Math.ceil((h.first + WINDOW_MS - now) / 60_000) : 0;
}
function hit(m: Map<string, Hits>, key: string, now: number) {
  const h = m.get(key);
  if (!h || now - h.first > WINDOW_MS) m.set(key, { n: 1, first: now });
  else h.n += 1;
}

/** before checking a password: refuses while this email or address is waiting */
export function checkLogin(email: string, ip: string, now = Date.now()) {
  const wait = Math.max(over(byEmail, email.trim().toLowerCase(), PER_EMAIL, now), over(byIp, ip, PER_IP, now));
  if (wait) throw new AppError(429, 'TOO_MANY_TRIES', `Too many wrong passwords. Please try again in ${wait} minute${wait === 1 ? '' : 's'}, or ask the admin to reset your password.`);
}
export function loginFailed(email: string, ip: string, now = Date.now()) {
  hit(byEmail, email.trim().toLowerCase(), now);
  hit(byIp, ip, now);
  // keep the maps small: old entries go
  if (byIp.size > 5000) for (const [k, h] of byIp) if (now - h.first > WINDOW_MS) byIp.delete(k);
  if (byEmail.size > 5000) for (const [k, h] of byEmail) if (now - h.first > WINDOW_MS) byEmail.delete(k);
}
export function loginOk(email: string) { byEmail.delete(email.trim().toLowerCase()); }
/** tests start clean */
export function resetLoginGuard() { byEmail.clear(); byIp.clear(); }
