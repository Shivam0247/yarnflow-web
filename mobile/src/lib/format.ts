/** Indian number formats, as in the designs: ₹ 3,36,900 · ₹ 6.80 L · 5,000 kg · 23 Dec */
import { t } from './i18n';

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const kgf = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

/** ₹ 3,36,900 */
export const rupees = (n: number | null | undefined) => `₹ ${inr.format(Math.round(Number(n ?? 0)))}`;
/** ₹ 141.50 (rates) */
export const rate = (n: number | null | undefined) => `₹ ${inr2.format(Number(n ?? 0))}`;
/** ₹ 6.80 L / ₹ 1.25 Cr / ₹ 48,000 — the short form used on cards */
export function lakhs(n: number | null | undefined) {
  const v = Number(n ?? 0);
  const a = Math.abs(v);
  if (a >= 1e7) return `₹ ${(v / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `₹ ${(v / 1e5).toFixed(2)} L`;
  return rupees(v);
}
/** 5,000 kg */
export const kg = (n: number | null | undefined) => `${kgf.format(Number(n ?? 0))} kg`;
export const num = (n: number | null | undefined) => kgf.format(Number(n ?? 0));

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const parse = (d: string) => { const [y, m, day] = d.slice(0, 10).split('-').map(Number); return { y, m, day }; };
/** 23 Dec (this year) or 23 Dec 2025 */
export function date(d: string | null | undefined) {
  if (!d) return '';
  const { y, m, day } = parse(d);
  return y === new Date().getFullYear() ? `${day} ${t(MON[m - 1])}` : `${day} ${t(MON[m - 1])} ${y}`;
}
/** 23 Dec 2026 */
export function dateLong(d: string | null | undefined) {
  if (!d) return '';
  const { y, m, day } = parse(d);
  return `${day} ${t(MON[m - 1])} ${y}`;
}
/** 10:42 am */
export function time(iso: string | null | undefined) {
  if (!iso) return '';
  const t = new Date(iso);
  return t.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
}
/** today in India, YYYY-MM-DD */
export const todayIso = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

/** the letter in the row badge, as the design: "Laxmi Creation" → "L" */
export function initials(name: string | null | undefined) {
  return (String(name ?? '').match(/[A-Za-z0-9]/)?.[0] ?? '·').toUpperCase();
}
/** 98250 47312 */
export function mobile(m: string | null | undefined) {
  const d = String(m ?? '').replace(/\D/g, '').slice(-10);
  return d.length === 10 ? `${d.slice(0, 5)} ${d.slice(5)}` : String(m ?? '');
}
/** "1 sauda" / "3 saudas", in the chosen language (the dictionary has '{n} sauda', '{n} saudas') */
export const plural = (n: number, one: string, many = one + 's') => t(`{n} ${n === 1 ? one : many}`, { n: num(n) });

/** Good morning / afternoon / evening (India time) */
export function greeting() {
  const h = new Date(Date.now() + 5.5 * 3_600_000).getUTCHours();
  return t(h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');
}

/** 20-10-2026 (the designs' date format) */
export function dmy(d: string | null | undefined) {
  if (!d) return '';
  const { y, m, day } = parse(d);
  return `${String(day).padStart(2, '0')}-${String(m).padStart(2, '0')}-${y}`;
}
/** 20-10 (short) */
export const dm = (d: string | null | undefined) => (d ? dmy(d).slice(0, 5) : '');
/** a timestamp from the server (ISO, or Postgres text "2026-12-23 15:43:19.974865+00") as a Date */
function at(iso: unknown) {
  const t = new Date(String(iso).trim().replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d{2})$/, '$1:00'));
  return Number.isNaN(t.getTime()) ? null : t;
}
/** 24-12-2026: the Indian date of a timestamp (a date alone is shown as it is), so it always agrees with hm() */
export function dmyAt(iso: unknown) {
  if (!iso) return '';
  const s = String(iso).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return dmy(s);
  const t = at(s);
  return t ? dmy(new Date(t.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10)) : '';
}
/** 5:02 PM (Indian time) */
export function hm(iso: unknown) {
  if (!iso) return '';
  const t = at(iso);
  if (!t) return '';
  return t.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
}
/** 1,41,500.00 (two decimals, no ₹) */
export const amt2 = (n: number | null | undefined) => new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n ?? 0));
/** ₹ 142.00 */
export const r2s = (n: number | null | undefined) => `₹ ${Number(n ?? 0).toFixed(2)}`;
