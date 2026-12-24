/**
 * Phone notifications: ask once after sign-in, send the phone's Expo push token to the ERP, and open the right
 * screen when a notification is tapped (order → that order, rates → today's rates, kyc → nothing in the app).
 */
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { post } from './api';
import { EAS_PROJECT_ID, VARIANT } from './config';

let lastToken: string | null = null;

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false })
});

/** register this phone for notifications (no-op on web, simulators, or when the user says no) */
export async function registerForPush(): Promise<string | null> {
  if (Platform.OS === 'web' || !Device.isDevice) return null;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', { name: 'Orders and rates', importance: AndroidImportance.HIGH, lightColor: '#EA580C' });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return null;
    const { data: token } = await Notifications.getExpoPushTokenAsync(EAS_PROJECT_ID ? { projectId: EAS_PROJECT_ID } : undefined);
    await post(VARIANT === 'sales' ? '/sales-app/push-token' : '/portal/push-token', { token, platform: Platform.OS });
    lastToken = token;
    return token;
  } catch {
    // a phone without Google Play services, or a build without a project id: the app works without notifications
    return null;
  }
}

/** sign-out: this phone stops getting notifications for that user */
export async function unregisterPush() {
  if (!lastToken) return;
  try { await post(VARIANT === 'sales' ? '/sales-app/sign-out' : '/portal/sign-out', { token: lastToken }); } catch { /* signed out anyway */ }
  lastToken = null;
}

/** where a tapped notification leads */
export function routeOf(data: Record<string, unknown> | undefined): string | null {
  if (!data) return null;
  if (data.kind === 'order' && data.id) return VARIANT === 'sales' ? `/sales/review/${data.id}` : `/customer/sauda/${data.id}`;
  if (data.kind === 'rates') return VARIANT === 'sales' ? '/sales/rates' : '/customer/rates';
  if (VARIANT === 'customer') {
    // a bill (and its dispatch), a payment in the ledger, bills falling due
    if (data.kind === 'bill' && data.id) return `/customer/invoice/${data.id}`;
    if (data.kind === 'ledger') return '/customer/accounts?tab=ledger';
    if (data.kind === 'outstanding') return '/customer/accounts?tab=outstanding';
  }
  return null;
}
