/** Customer app: sign-in screens when signed out, everything else only when signed in. */
import { Stack } from 'expo-router';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme';

export default function CustomerLayout() {
  const { customer } = useSession();
  const { c } = useTheme();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: 'slide_from_right' }}>
      <Stack.Protected guard={!customer}>
        <Stack.Screen name="login" />
        <Stack.Screen name="otp" />
        <Stack.Screen name="kyc" />
      </Stack.Protected>
      <Stack.Protected guard={!!customer}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="order/new" />
        <Stack.Screen name="order/review" />
        <Stack.Screen name="order/[id]" />
        <Stack.Screen name="ledger" />
        <Stack.Screen name="outstanding" />
        <Stack.Screen name="firm" options={{ presentation: 'modal' }} />
      </Stack.Protected>
    </Stack>
  );
}
