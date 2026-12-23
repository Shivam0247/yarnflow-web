/**
 * Login codes by SMS, through MSG91's OTP service (India: needs a DLT-registered OTP template).
 * Set on the server (deploy/.env):
 *   MSG91_AUTHKEY        the account's auth key
 *   MSG91_OTP_TEMPLATE   the OTP template id (its text holds ##OTP##)
 * Without them the Customer app's "Send OTP" sends the code on WhatsApp instead (and says so).
 */
import { conflict } from '../lib/errors.js';

export const smsConfigured = () => !!(process.env.MSG91_AUTHKEY && process.env.MSG91_OTP_TEMPLATE);

export async function sendSmsOtp(mobile: string, code: string) {
  const to = '91' + mobile.replace(/\D/g, '').slice(-10);
  const url = `https://control.msg91.com/api/v5/otp?template_id=${encodeURIComponent(process.env.MSG91_OTP_TEMPLATE!)}&mobile=${to}&otp=${code}&otp_expiry=10`;
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers: { authkey: process.env.MSG91_AUTHKEY!, accept: 'application/json', 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(15_000) });
  } catch {
    throw conflict('Could not send the SMS right now. Please use "Get OTP on WhatsApp"');
  }
  const j = (await res.json().catch(() => ({}))) as { type?: string; message?: string };
  if (!res.ok || j.type === 'error') throw conflict('Could not send the SMS (' + (j.message || res.status) + '). Please use "Get OTP on WhatsApp"');
}
