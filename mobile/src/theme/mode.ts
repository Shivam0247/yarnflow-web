/**
 * Light / dark: the phone's setting (System), or always Light or always Dark — chosen in Profile, kept on the phone.
 * The app's screens follow it at once; on a phone the native parts (keyboard, pickers, alerts) follow it too.
 */
import { useSyncExternalStore } from 'react';
import { Appearance, Platform } from 'react-native';
import { getJson, setJson } from '@/lib/storage';

export type Mode = 'system' | 'light' | 'dark';
const KEY = 'yf.theme';
let mode: Mode = 'system';
const subs = new Set<() => void>();

function apply(m: Mode) {
  mode = m;
  // native UI too (not in a web preview, where the browser's setting stays)
  if (Platform.OS !== 'web') { try { Appearance.setColorScheme(m === 'system' ? 'unspecified' : m); } catch { /* older systems: the screens still follow */ } }
  subs.forEach((f) => f());
}

/** at start: the saved choice */
export async function loadMode() {
  const saved = await getJson<Mode>(KEY);
  if (saved === 'light' || saved === 'dark' || saved === 'system') apply(saved);
}
export async function setMode(m: Mode) {
  apply(m);
  await setJson(KEY, m);
}
export function useMode(): Mode {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => mode, () => mode);
}
