/**
 * Errors the app meets on a phone go to the office (ERP › Tools › App errors): a crash, an error nobody caught, a
 * screen that failed to draw. Each carries the app version, phone and screen; the same error is sent once a minute
 * at most, and a report that cannot be sent is dropped (it must never cause another error).
 */
import * as Application from 'expo-application';
import * as Updates from 'expo-updates';
import { Platform } from 'react-native';
import { authToken } from './api';
import { API_URL, VARIANT } from './config';

let screen: string | null = null;
/** the screen on show, kept by the root layout */
export const setScreen = (s: string | null) => { screen = s; };
const sent = new Map<string, number>();

export function reportError(e: unknown, fatal = false) {
  try {
    const err = e instanceof Error ? e : new Error(typeof e === 'string' ? e : JSON.stringify(e));
    const key = err.message + '|' + (err.stack ?? '').slice(0, 200);
    const now = Date.now();
    if ((sent.get(key) ?? 0) > now - 60_000) return;
    sent.set(key, now);
    const version = [Application.nativeApplicationVersion ?? '', Updates.updateId ? 'u' + Updates.updateId.slice(0, 8) : ''].filter(Boolean).join(' · ') || null;
    const token = authToken();
    void fetch(`${API_URL}/api/app-errors`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({
        app: VARIANT, version, platform: `${Platform.OS} ${String(Platform.Version ?? '')}`.trim(),
        device: Platform.OS === 'web' ? (typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 120) : null) : [Application.applicationName, Platform.OS].filter(Boolean).join(' '),
        screen, message: err.message.slice(0, 2000) || 'Error', stack: (err.stack ?? '').slice(0, 8000) || null, fatal
      })
    }).catch(() => undefined);
  } catch { /* reporting must never fail the app */ }
}

let installed = false;
/** catch what nothing else caught: on a phone the JS error handler, on the web the window's error events */
export function installErrorReporting() {
  if (installed) return;
  installed = true;
  const g = globalThis as unknown as { ErrorUtils?: { getGlobalHandler: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler: (f: (e: unknown, fatal?: boolean) => void) => void } };
  if (g.ErrorUtils) {
    const prev = g.ErrorUtils.getGlobalHandler();
    g.ErrorUtils.setGlobalHandler((e, fatal) => { reportError(e, !!fatal); prev(e, fatal); });
  }
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.addEventListener('error', (ev) => reportError(ev.error ?? ev.message));
    window.addEventListener('unhandledrejection', (ev) => reportError(ev.reason));
  }
}
