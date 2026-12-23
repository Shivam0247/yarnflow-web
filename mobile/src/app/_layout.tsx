import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, useFonts } from '@expo-google-fonts/inter';
import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { routeOf } from '@/lib/push';
import { SessionProvider, useSession } from '@/lib/session';
import { useTheme } from '@/theme';

void SplashScreen.preventAutoHideAsync();

function Root() {
  const { ready } = useSession();
  const { c, dark } = useTheme();
  const [fonts] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });

  useEffect(() => { if (ready && fonts) void SplashScreen.hideAsync(); }, [ready, fonts]);

  // a tapped notification opens its order / today's rates
  useEffect(() => {
    if (Platform.OS === 'web' || !ready) return;
    const open = (data: Record<string, unknown> | undefined) => { const to = routeOf(data); if (to) router.push(to as never); };
    const last = Notifications.getLastNotificationResponse();
    if (last) open(last.notification.request.content.data);
    const sub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification.request.content.data));
    return () => sub.remove();
  }, [ready]);

  if (!ready || !fonts) return null;
  return (
    <>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: 'slide_from_right' }} />
    </>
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
