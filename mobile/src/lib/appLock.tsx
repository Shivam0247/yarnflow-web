/**
 * App lock (both apps): when turned on in Profile, the app asks for the phone's fingerprint / Face ID (or its PIN)
 * when it opens and when it comes back after a minute or more away, so no one else with the phone sees the accounts.
 * Kept per phone; off on the web preview and on phones with no lock set.
 */
import * as LocalAuthentication from 'expo-local-authentication';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { useTheme } from '@/theme';
import { Button, Logo, Txt } from '@/ui/kit';
import { getItem, setItem } from './storage';
import { t } from './i18n';

const KEY = 'yf.appLock';
/** away this long (ms) and the app asks again */
const AWAY_MS = 60_000;

/** whether this phone can lock the app: a fingerprint / face, or at least a PIN or pattern, is set */
export async function lockAvailable() {
  if (Platform.OS === 'web') return false;
  try { return (await LocalAuthentication.getEnrolledLevelAsync()) >= LocalAuthentication.SecurityLevel.SECRET; } catch { return false; }
}
export async function lockOn() { return Platform.OS !== 'web' && (await getItem(KEY)) === '1'; }

/** ask the phone (fingerprint / Face ID, falling back to the phone's PIN) */
export async function verify(prompt = 'Unlock YarnFlow') {
  const r = await LocalAuthentication.authenticateAsync({ promptMessage: t(prompt), cancelLabel: t('Cancel'), disableDeviceFallback: false });
  return r.success;
}

/** turn the lock on (only after the phone confirms it is the owner) or off */
export async function setLock(on: boolean): Promise<{ ok: boolean; reason?: string }> {
  if (on) {
    if (!(await lockAvailable())) return { ok: false, reason: t('Set a fingerprint, face or screen lock on this phone first.') };
    if (!(await verify('Turn on app lock'))) return { ok: false };
  }
  await setItem(KEY, on ? '1' : null);
  return { ok: true };
}

/**
 * The lock over the app while it is locked. `active`: someone is signed in (no lock on the sign-in screen).
 */
export function AppLock({ active }: { active: boolean }) {
  const { c } = useTheme();
  const [locked, setLocked] = useState(false);
  const [checked, setChecked] = useState(false);
  const away = useRef<number | null>(null);
  const asking = useRef(false);

  const unlock = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    try { if (await verify()) setLocked(false); } finally { asking.current = false; }
  }, []);

  // opening the app: locked if the lock is on
  useEffect(() => {
    let live = true;
    void (async () => {
      const on = active && (await lockOn());
      if (!live) return;
      setLocked(on); setChecked(true);
    })();
    return () => { live = false; };
  }, [active]);

  // back after a minute or more away: locked again
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') away.current = Date.now();
      if (s === 'active') {
        const gone = away.current !== null && Date.now() - away.current >= AWAY_MS;
        away.current = null;
        if (gone && active) void lockOn().then((on) => { if (on) setLocked(true); });
      }
    });
    return () => sub.remove();
  }, [active]);

  // ask at once when it locks
  useEffect(() => { if (locked) void unlock(); }, [locked, unlock]);

  if (!active || (!locked && checked)) return null;
  // until the setting is read, cover the app (nothing shows through for a moment)
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32 }}>
      {locked ? (
        <>
          <Logo size={56} />
          <Txt size={18} w={600}>{t('YarnFlow is locked')}</Txt>
          <Txt size={14} color="t3" center>{t('Use your fingerprint, face or phone PIN to open it.')}</Txt>
          <Button primary large title={t('Unlock')} onPress={() => void unlock()} style={{ alignSelf: 'stretch' }} />
        </>
      ) : null}
    </View>
  );
}

/** the Profile setting: whether the phone can lock the app, whether it is on, and turning it on / off */
export function useLockSetting() {
  const [state, setState] = useState<{ available: boolean; on: boolean } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all([lockAvailable(), lockOn()]).then(([available, on]) => { if (live) setState({ available, on }); });
    return () => { live = false; };
  }, []);
  const toggle = useCallback(async () => {
    if (!state) return;
    setMsg(null);
    const r = await setLock(!state.on);
    if (r.ok) setState({ ...state, on: !state.on });
    else if (r.reason) setMsg(r.reason);
  }, [state]);
  return { shown: Platform.OS !== 'web', available: state?.available ?? false, on: state?.on ?? false, toggle, msg };
}
