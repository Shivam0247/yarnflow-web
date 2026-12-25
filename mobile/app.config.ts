/**
 * Two apps from this one project:
 *   APP_VARIANT=customer  → "Shree Umiya Yarn" (Customer app, for parties)
 *   APP_VARIANT=sales     → "Umiya Sales" (Sales app, for staff)
 * Each has its own name, icon, bundle id and store listing; both talk to the same ERP server (API_URL).
 *
 *   API_URL            the ERP's address, e.g. https://erp.shreeumiyayarn.com   (no /api at the end)
 *   PORTAL_COMPANY_ID  (Customer app) the company group new-customer requests go to; empty = the server's default
 *   EAS_PROJECT_ID     the Expo project id of this app (from `eas init`; one per app, as each has its own slug), needed
 *                      for push notifications and for updates sent with `eas update` (fixes without a store release)
 */
import type { ConfigContext, ExpoConfig } from 'expo/config';

const variant = (process.env.APP_VARIANT === 'sales' ? 'sales' : 'customer') as 'customer' | 'sales';
const isSales = variant === 'sales';
const projectId = process.env.EAS_PROJECT_ID || '';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: isSales ? 'Umiya Sales' : 'Shree Umiya Yarn',
  slug: isSales ? 'umiya-sales' : 'umiya-customer',
  scheme: isSales ? 'umiyasales' : 'umiyayarn',
  version: '1.0.0',
  // a JS update from `eas update` reaches only builds of the same app version (a native change needs a store build)
  runtimeVersion: { policy: 'appVersion' },
  updates: projectId ? { url: `https://u.expo.dev/${projectId}`, checkAutomatically: 'ON_LOAD', fallbackToCacheTimeout: 0 } : { enabled: false },
  // a tablet turns either way (the content keeps to a column in the middle); a phone is kept upright at start (app/_layout)
  orientation: 'default',
  icon: isSales ? './assets/brand/icon-sales.png' : './assets/brand/icon.png',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: isSales ? 'in.shreeumiyayarn.sales' : 'in.shreeumiyayarn.customer',
    supportsTablet: true,
    infoPlist: { ITSAppUsesNonExemptEncryption: false }
  },
  android: {
    package: isSales ? 'in.shreeumiyayarn.sales' : 'in.shreeumiyayarn.customer',
    // the company's yarn-wheel mark: on white for the Customer app, on dark for the Sales app (told apart on the phone)
    adaptiveIcon: { backgroundColor: isSales ? '#1C1917' : '#FFFFFF', foregroundImage: './assets/brand/adaptive.png' },
    permissions: ['android.permission.POST_NOTIFICATIONS'],
    predictiveBackGestureEnabled: false
  },
  web: { output: 'single', favicon: './assets/brand/favicon.png' },
  plugins: [
    // routes load together on every platform (phones never split them; the web preview matches the phones)
    ['expo-router', { asyncRoutes: { web: false, default: false } }],
    'expo-secure-store',
    ['expo-image-picker', { photosPermission: 'Choose a photo of your KYC documents (GST certificate, PAN, Aadhaar, cheque).', cameraPermission: 'Take a photo of your KYC documents.', microphonePermission: false }],
    ['expo-notifications', { color: '#EA580C' }],
    ['expo-local-authentication', { faceIDPermission: 'Use Face ID to open the app, so no one else with your phone sees your accounts.' }],
    // Sales app visit log: where the phone was when a visit is logged (only then, never in the background)
    ['expo-location', { locationWhenInUsePermission: 'Note where you are when you log a customer visit.', locationAlwaysPermission: false, locationAlwaysAndWhenInUsePermission: false, motionUsagePermission: false }],
    'expo-updates',
    ['expo-splash-screen', { backgroundColor: '#FFFFFF', image: './assets/brand/splash.png', imageWidth: 96, dark: { backgroundColor: '#141414' } }]
  ],
  experiments: { reactCompiler: true },
  extra: {
    variant,
    apiUrl: (process.env.API_URL || 'http://localhost:4000').replace(/\/+$/, ''),
    portalCompanyId: process.env.PORTAL_COMPANY_ID ? Number(process.env.PORTAL_COMPANY_ID) : null,
    eas: projectId ? { projectId } : undefined
  }
});
