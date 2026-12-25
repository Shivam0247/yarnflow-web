/** Sales app: sign in → (a user of several company groups: choose one) → the app */
import { Stack } from 'expo-router';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme';

export default function SalesLayout() {
  const { sales } = useSession();
  const { c } = useTheme();
  const inApp = !!sales?.companyId;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: 'slide_from_right' }}>
      <Stack.Protected guard={!sales}>
        <Stack.Screen name="login" />
        <Stack.Screen name="otp" />
      </Stack.Protected>
      <Stack.Protected guard={!!sales}>
        <Stack.Screen name="company" />
      </Stack.Protected>
      <Stack.Protected guard={inApp}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="review/[id]" />
        <Stack.Screen name="approved" options={{ gestureEnabled: false }} />
        <Stack.Screen name="denier" />
        <Stack.Screen name="party/[id]" />
        <Stack.Screen name="group/[id]" />
        <Stack.Screen name="book" />
        <Stack.Screen name="profile" />
        <Stack.Screen name="visits" />
        <Stack.Screen name="publish-rates" />
      </Stack.Protected>
    </Stack>
  );
}
