/**
 * Where the sign-in is kept: the phone's secure store (Keychain on iPhone, Keystore on Android); in a web preview,
 * the browser's storage.
 */
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const web = Platform.OS === 'web';

export async function getItem(key: string): Promise<string | null> {
  if (web) {
    try { return globalThis.localStorage?.getItem(key) ?? null; } catch { return null; }
  }
  return SecureStore.getItemAsync(key);
}
export async function setItem(key: string, value: string | null) {
  if (web) {
    try { if (value === null) globalThis.localStorage?.removeItem(key); else globalThis.localStorage?.setItem(key, value); } catch { /* private mode */ }
    return;
  }
  if (value === null) await SecureStore.deleteItemAsync(key);
  else await SecureStore.setItemAsync(key, value);
}
export async function getJson<T>(key: string): Promise<T | null> {
  const s = await getItem(key);
  if (!s) return null;
  try { return JSON.parse(s) as T; } catch { return null; }
}
export const setJson = (key: string, v: unknown) => setItem(key, v === null || v === undefined ? null : JSON.stringify(v));
