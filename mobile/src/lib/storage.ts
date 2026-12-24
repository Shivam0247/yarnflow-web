/**
 * Where the sign-in is kept: the tokens in the phone's secure store (Keychain on iPhone, Keystore on Android), which
 * holds small values only; who is signed in (the user, firms, companies) in a file of the app's own. In a web
 * preview, the browser's storage.
 */
import { File, Paths } from 'expo-file-system';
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

/** larger, non-secret JSON (the signed-in user's profile): a file in the app's documents */
export async function getFileJson<T>(key: string): Promise<T | null> {
  if (web) return getJson<T>(key + '.file');
  try {
    const f = new File(Paths.document, key + '.json');
    return f.exists ? (JSON.parse(await f.text()) as T) : null;
  } catch { return null; }
}
export async function setFileJson(key: string, v: unknown) {
  if (web) return setJson(key + '.file', v);
  try {
    const f = new File(Paths.document, key + '.json');
    if (v === null || v === undefined) { if (f.exists) f.delete(); return; }
    if (!f.exists) f.create();
    f.write(JSON.stringify(v));
  } catch { /* the next start signs in again */ }
}
