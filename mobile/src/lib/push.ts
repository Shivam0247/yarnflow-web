/**
 * Phone notifications: ask once after sign-in, send the phone's Expo push token to the ERP, and open the right
 * screen when a notification is tapped (order → that order, rates → today's rates, kyc → nothing in the app), and
 * approve an order from the notification's Approve button (Sales app).
 */
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { ApiError, post } from './api';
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
    // Sales app: an order with nothing to review (today's rates, within limit, nothing overdue) carries Approve / Open
    if (VARIANT === 'sales') {
      await Notifications.setNotificationCategoryAsync('order_quick', [
        { identifier: 'approve', buttonTitle: 'Approve', options: { opensAppToForeground: true, isAuthenticationRequired: true } },
        { identifier: 'open', buttonTitle: 'Open', options: { opensAppToForeground: true } }
      ]);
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

/** sign-out: the server ends this phone's sign-in, and the phone stops getting notifications for that user */
export async function unregisterPush() {
  try { await post(VARIANT === 'sales' ? '/sales-app/sign-out' : '/portal/sign-out', lastToken ? { token: lastToken } : {}); } catch { /* signed out anyway */ }
  lastToken = null;
}

/** where a tapped notification leads */
export function routeOf(data: Record<string, unknown> | undefined): string | null {
  if (!data) return null;
  if (data.kind === 'order' && data.id) return VARIANT === 'sales' ? `/sales/review/${data.id}` : `/customer/sauda/${data.id}`;
  if (data.kind === 'rates') return VARIANT === 'sales' ? '/sales/rates' : '/customer/rates';
  // the Sales app morning summary: what needs doing first
  if (VARIANT === 'sales' && data.kind === 'summary') return data.open === 'approvals' ? '/sales/approvals' : data.open === 'collections' ? '/sales/collections?tab=promised' : '/sales/home';
  if (VARIANT === 'customer') {
    // a bill (and its dispatch), a payment in the ledger, bills falling due
    if (data.kind === 'bill' && data.id) return `/customer/invoice/${data.id}`;
    if (data.kind === 'ledger') return '/customer/accounts?tab=ledger';
    if (data.kind === 'outstanding') return '/customer/accounts?tab=outstanding';
  }
  return null;
}

type Decided = { id: number; by: string; at: string; rate: number; nextId?: number | null; left: number; notified: { app: boolean } };
/**
 * Approve from the notification's button (Sales app): the server approves only while the order is as it came in
 * (today's rate unchanged); otherwise the review screen opens with the reason.
 */
export async function quickApprove(id: number): Promise<{ to: string; params: Record<string, string> }> {
  try {
    const r = await post<Decided>(`/sales-app/review/${id}/decide`, { action: 'approve', quick: true });
    return { to: '/sales/approved', params: { id: String(id), action: 'approve', by: r.by, at: r.at, rate: String(r.rate), next: r.nextId ? String(r.nextId) : '', left: String(r.left), app: r.notified.app ? '1' : '' } };
  } catch (e) {
    return { to: `/sales/review/${id}`, params: { notice: e instanceof ApiError ? e.message : 'Could not approve from the notification. Review it here.' } };
  }
}
