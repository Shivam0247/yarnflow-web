import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, useFonts } from '@expo-google-fonts/inter';
import * as Notifications from 'expo-notifications';
import { router, Stack, usePathname, type ErrorBoundaryProps } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import { loadMode } from '@/theme/mode';
import * as SplashScreen from 'expo-splash-screen';
import * as Updates from 'expo-updates';
import { StatusBar } from 'expo-status-bar';
import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Dimensions, Platform, Pressable, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { get } from '@/lib/api';
import { AppLock } from '@/lib/appLock';
import { loadLang, t, useLang } from '@/lib/i18n';
import { netState, subscribeNet } from '@/lib/offline';
import { VARIANT } from '@/lib/config';
import { quickApprove, routeOf } from '@/lib/push';
import { installErrorReporting, reportError, setScreen } from '@/lib/report';
import { SessionProvider, useSession } from '@/lib/session';
import { useTheme } from '@/theme';
import { Button, Txt } from '@/ui/kit';

void SplashScreen.preventAutoHideAsync();
installErrorReporting();

/** a screen that failed to draw: reported to the office, and the user can try again instead of a blank app */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const { c } = useTheme();
  useEffect(() => { reportError(error, true); }, [error]);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }}>
      <Txt size={18} w={600} center>{t('Something went wrong')}</Txt>
      <Txt color="t3" center>{t('We have told our team. Please try again.')}</Txt>
      <Button primary title={t('Try again')} onPress={() => { void retry(); }} />
    </View>
  );
}

/**
 * Updates sent with `eas update` download in the background when the app opens or comes back after half an hour;
 * once one is ready a bar offers to restart into it (otherwise it starts with the next launch).
 */
function UpdateBar() {
  const { c } = useTheme();
  const { isUpdatePending } = Updates.useUpdates();
  const last = useRef(0);
  useEffect(() => {
    if (!Updates.isEnabled) return;
    const check = () => {
      if (Date.now() - last.current < 30 * 60_000) return;
      last.current = Date.now();
      Updates.checkForUpdateAsync().then((r) => (r.isAvailable ? Updates.fetchUpdateAsync() : null)).catch(() => null);
    };
    check();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') check(); });
    return () => sub.remove();
  }, []);
  if (!Updates.isEnabled || !isUpdatePending) return null;
  return (
    <View style={{ position: 'absolute', left: 12, right: 12, bottom: 96, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, backgroundColor: c.ib }}>
      <Txt size={14} w={500} style={{ flex: 1, color: c.it }}>{t('A new version is ready')}</Txt>
      <Pressable accessibilityRole="button" onPress={() => { void Updates.reloadAsync(); }} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: c.it }}>
        <Txt size={14} w={600} style={{ color: c.ib }}>{t('Restart')}</Txt>
      </Pressable>
    </View>
  );
}

/** no connection: says so, and from when the figures on screen are; checks every 15 seconds until it is back */
function OfflineBar() {
  const { c } = useTheme();
  const net = useSyncExternalStore(subscribeNet, netKey, netKey);
  const { online, staleSince } = netState();
  useEffect(() => {
    if (online) return;
    const t = setInterval(() => { get('/ping').catch(() => null); }, 15_000);
    return () => clearInterval(t);
  }, [online]);
  if (online || !net) return null;
  const at = staleSince ? new Date(staleSince) : null;
  const when = at ? at.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }) : null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 12, right: 12, bottom: 148, alignItems: 'center' }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('No connection. Try again')} onPress={() => { get('/ping').catch(() => null); }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, backgroundColor: c.ib }}>
        <Txt size={13} w={500} style={{ color: c.it }}>{when ? t('No connection · figures from {when}', { when }) : t('No connection')}</Txt>
        <Txt size={13} w={600} style={{ color: c.it, opacity: 0.7 }}>{t('Retry')}</Txt>
      </Pressable>
    </View>
  );
}
const netKey = () => { const n = netState(); return `${n.online ? 1 : 0}:${n.staleSince ?? ''}`; };

function Root() {
  const { ready, customer, sales, selectAccount } = useSession();
  const { c, dark } = useTheme();
  const [fonts] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  // the language chosen on this phone: read before the app shows, and the whole app redrawn when it changes
  const lang = useLang();
  const [langReady, setLangReady] = useState(false);
  useEffect(() => { void Promise.all([loadLang(), loadMode()]).finally(() => setLangReady(true)); }, []);
  // a phone is kept upright (the screens are laid out for it); a tablet turns either way
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const { width, height } = Dimensions.get('screen');
    if (Math.min(width, height) < 600) void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => undefined);
  }, []);
  const path = usePathname();
  useEffect(() => { setScreen(path); }, [path]);

  useEffect(() => { if (ready && fonts && langReady) void SplashScreen.hideAsync(); }, [ready, fonts, langReady]);

  // a tapped notification opens its order / today's rates
  useEffect(() => {
    if (Platform.OS === 'web' || !ready) return;
    // a notice of another firm of the group opens with that firm chosen
    const open = async (data: Record<string, unknown> | undefined) => {
      const to = routeOf(data);
      if (!to) return;
      const pid = Number(data?.partyId);
      if (pid && customer && customer.accountId !== pid && customer.accounts.some((a) => a.id === pid)) await selectAccount(pid).catch(() => null);
      router.push(to as never);
    };
    const respond = async (r: Notifications.NotificationResponse) => {
      // handled once: the app opened later must not act on the same tap again
      Notifications.clearLastNotificationResponse();
      const data = r.notification.request.content.data;
      // Sales app: the Approve button of a new order
      if (VARIANT === 'sales' && r.actionIdentifier === 'approve' && data?.kind === 'order' && Number(data.id)) {
        const q = await quickApprove(Number(data.id));
        router.push({ pathname: q.to as never, params: q.params });
        return;
      }
      await open(data);
    };
    const last = Notifications.getLastNotificationResponse();
    if (last) void respond(last);
    const sub = Notifications.addNotificationResponseReceivedListener((r) => { void respond(r); });
    return () => sub.remove();
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ready || !fonts || !langReady) return null;
  return (
    <Fragment key={lang}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: 'slide_from_right' }} />
      <UpdateBar />
      {customer || sales ? <OfflineBar /> : null}
      <AppLock active={!!(customer || sales)} />
    </Fragment>
  );
}

export default function Layout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <Root />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
