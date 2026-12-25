/**
 * The apps' languages: English, Gujarati, Hindi. Every text on screen goes through t('English text'), which gives it in
 * the chosen language (the English when a line has no translation yet, so nothing ever shows blank). Texts with
 * figures use names in braces: t('{n} firms', { n: 5 }). Labels the server sends (a sauda's status, an error) go
 * through the same dictionary.
 *
 * The choice is kept on the phone (and, for a customer, on their profile); changing it redraws the whole app.
 * Rupees, kg, figures and bill numbers stay as they are.
 */
import { useSyncExternalStore } from 'react';
import { gu } from './i18n/gu';
import { hi } from './i18n/hi';
import { getItem, setItem } from './storage';

export type Lang = 'en' | 'gu' | 'hi';
export const LANGS: { key: Lang; label: string; pref: 'English' | 'ગુજરાતી' | 'हिन्दी' }[] = [
  { key: 'en', label: 'English', pref: 'English' },
  { key: 'gu', label: 'ગુજરાતી', pref: 'ગુજરાતી' },
  { key: 'hi', label: 'हिन्दी', pref: 'हिन्दी' }
];
const DICT: Record<Exclude<Lang, 'en'>, Record<string, string>> = { gu, hi };
const KEY = 'yf.lang';

let lang: Lang = 'en';
const subs = new Set<() => void>();

/** the text in the chosen language, with {names} filled in */
export function t(s: string, v?: Record<string, string | number>): string {
  let out = lang === 'en' ? s : DICT[lang][s] ?? s;
  if (v) out = out.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m));
  return out;
}
/** a text from the server (a status, a label, an error): translated when the dictionary has it */
export const ts = (s: string | null | undefined) => (s ? t(s) : '');

export const currentLang = () => lang;
/** the locale for dates written out (weekday, month) in the chosen language */
export const dateLocale = () => (lang === 'gu' ? 'gu-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN');
export async function loadLang() {
  const saved = (await getItem(KEY)) as Lang | null;
  if (saved && (saved === 'en' || saved in DICT)) lang = saved;
}
export async function setLang(l: Lang) {
  if (l === lang) return;
  lang = l;
  await setItem(KEY, l);
  subs.forEach((f) => f());
}
/** the language from a customer's saved preference ('ગુજરાતી' …), when the phone has none of its own yet */
export const langOfPref = (p: string | null | undefined): Lang | null => LANGS.find((x) => x.pref === p)?.key ?? null;

/** re-render on a change of language (the root uses it to redraw the app) */
export function useLang() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => lang, () => lang);
}

/** a yarn's finish and shade as the catalogue sends them ("Semi dull · raw white"), word group by word group */
export const tYarn = (s: string | null | undefined) =>
  (s ?? '').split(' · ').map((p) => { const k = p.trim().toLowerCase(); const out = t(k); return out === k ? p : out; }).join(' · ');

/**
 * A sentence built by the server ("Oldest bill 412 days", "Last paid 02-04 · ₹ 95,000"), in the chosen language: each
 * part between " · " is looked up as it is, else matched to one of the server's known patterns, else kept.
 */
const PATTERNS: [RegExp, string, string[]][] = [
  [/^Oldest bill (\d+) days$/, 'Oldest bill {n} days', ['n']],
  [/^Last paid (\S+)$/, 'Last paid {date}', ['date']],
  [/^Usually pays in (\d+) days$/, 'Usually pays in {n} days', ['n']],
  [/^No sauda since (\S+)$/, 'No sauda since {date}', ['date']],
  [/^Promised for (\S+)$/, 'Promised for {date}', ['date']],
  [/^Promised (\S+)$/, 'Promised {date}', ['date']],
  [/^paid (₹ [\d,]+)$/, 'paid {amount}', ['amount']],
  [/^(₹ [\d,]+) paid so far$/, '{amount} paid so far', ['amount']],
  [/^(₹ [\d,.]+(?: L| Cr)?) promised for (\S+)$/, '{amount} promised for {date}', ['amount', 'date']],
  [/^Old follow-up of (\S+)$/, 'Old follow-up of {date}', ['date']],
  [/^Overdue (₹ [\d,]+)$/, 'Overdue {amount}', ['amount']],
  [/^Due (\S+)$/, 'Due {date}', ['date']],
  [/^(\d+) bills?$/, '{n} bills', ['n']],
  [/^(\d+) firms?$/, '{n} firms', ['n']],
  [/^(\d+)–(\d+) days$/, '{a}–{b} days', ['a', 'b']],
  [/^(\d+) days?$/, '{n} days', ['n']],
  [/^([\d,]+) of ([\d,]+ kg) sent$/, '{a} of {b} sent', ['a', 'b']],
  [/^([\d,]+) of ([\d,]+ kg) sent @ (₹ [\d.]+)$/, '{a} of {b} sent @ {rate}', ['a', 'b', 'rate']],
  [/^([\d,]+ kg) @ (₹ [\d.]+) offered$/, '{qty} @ {rate} offered', ['qty', 'rate']],
  [/^Customer accepted (₹ [\d.]+\/kg)$/, 'Customer accepted {rate}', ['rate']],
  [/^Customer declined (₹ [\d.]+\/kg)$/, 'Customer declined {rate}', ['rate']],
  [/^Offer (₹ [\d,.]+)$/, 'Offer {rate}', ['rate']]
];
export function tp(s: string | null | undefined): string {
  if (!s) return '';
  if (lang === 'en') return s;
  const whole = t(s);
  if (whole !== s) return whole;
  return s.split(' · ').map((part) => {
    const exact = t(part);
    if (exact !== part) return exact;
    for (const [re, key, names] of PATTERNS) {
      const m = re.exec(part);
      if (m) return t(key, Object.fromEntries(names.map((n, i) => [n, m[i + 1]])));
    }
    return part;
  }).join(' · ');
}
