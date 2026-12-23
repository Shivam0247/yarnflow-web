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
