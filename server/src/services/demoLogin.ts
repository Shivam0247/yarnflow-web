/**
 * Demo sign-in for testing the phone apps before WhatsApp / SMS codes are set up (or for a store reviewer):
 * for the numbers listed in APP_DEMO_LOGINS, the code is APP_DEMO_CODE and nothing is sent. Off unless both are set,
 * and only until APP_DEMO_UNTIL (a date, required): a forgotten setting cannot leave a fixed code working for good.
 *
 *   APP_DEMO_LOGINS=9825547072,9000000001   APP_DEMO_CODE=482913   APP_DEMO_UNTIL=2027-01-31
 */
const ist = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

export function demoCodeFor(mobile: string): string | null {
  const list = String(process.env.APP_DEMO_LOGINS ?? '').split(',').map((s) => s.replace(/\D/g, '').slice(-10)).filter((s) => s.length === 10);
  const code = String(process.env.APP_DEMO_CODE ?? '').trim();
  const until = String(process.env.APP_DEMO_UNTIL ?? '').trim();
  if (!list.length || !/^\d{6}$/.test(code) || !/^\d{4}-\d{2}-\d{2}$/.test(until) || ist() > until) return null;
  return list.includes(mobile.replace(/\D/g, '').slice(-10)) ? code : null;
}
