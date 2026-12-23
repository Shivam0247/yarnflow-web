/** Indian number formats, as in the designs: ₹ 3,36,900 · ₹ 6.80 L · 5,000 kg · 23 Dec */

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
  return y === new Date().getFullYear() ? `${day} ${MON[m - 1]}` : `${day} ${MON[m - 1]} ${y}`;
}
/** 23 Dec 2026 */
export function dateLong(d: string | null | undefined) {
  if (!d) return '';
  const { y, m, day } = parse(d);
  return `${day} ${MON[m - 1]} ${y}`;
}
/** 10:42 am */
export function time(iso: string | null | undefined) {
  if (!iso) return '';
  const t = new Date(iso);
  return t.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
}
/** today in India, YYYY-MM-DD */
export const todayIso = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

/** first letters for the round party badge: "Laxmi Creation" → "LC" */
export function initials(name: string | null | undefined) {
  const w = String(name ?? '').replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? '') + (w[1]?.[0] ?? w[0]?.[1] ?? '')).toUpperCase() || '·';
}
/** 98250 47312 */
export function mobile(m: string | null | undefined) {
  const d = String(m ?? '').replace(/\D/g, '').slice(-10);
  return d.length === 10 ? `${d.slice(0, 5)} ${d.slice(5)}` : String(m ?? '');
}
export const plural = (n: number, one: string, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;

/** Good morning / afternoon / evening (India time) */
export function greeting() {
  const h = new Date(Date.now() + 5.5 * 3_600_000).getUTCHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
