/** Customer app: sign-in screens when signed out, everything else only when signed in. */
import { router, Stack, useSegments } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme';

export default function CustomerLayout() {
  const { customer, signedOutReason } = useSession();
  const seg = useSegments() as string[];
  const { c } = useTheme();
  // signed out (by the user, or by the app because the firm / party group was blocked): always to Log in,
  // where the reason shows, not to whichever signed-out screen comes first
  const was = useRef(!!customer);
  useEffect(() => {
    if (!customer && (was.current || (signedOutReason && seg[1] !== 'login'))) router.replace('/customer/login');
    was.current = !!customer;
  }, [customer, signedOutReason, seg]);
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: 'slide_from_right' }}>
      <Stack.Protected guard={!customer}>
        <Stack.Screen name="login" />
        <Stack.Screen name="otp" />
        <Stack.Screen name="kyc" />
      </Stack.Protected>
      <Stack.Protected guard={!!customer}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="denier" />
        <Stack.Screen name="confirm" />
        <Stack.Screen name="sent" options={{ gestureEnabled: false }} />
        <Stack.Screen name="sauda/[id]" />
        <Stack.Screen name="invoice/[id]" />
        <Stack.Screen name="pay" />
        <Stack.Screen name="documents" />
        <Stack.Screen name="addresses" />
        <Stack.Screen name="yarns" />
        <Stack.Screen name="firm" options={{ presentation: 'modal' }} />
      </Stack.Protected>
    </Stack>
  );
}
