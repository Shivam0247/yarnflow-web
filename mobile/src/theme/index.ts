/**
 * The design's tokens (Shree Umiya Yarn app designs), light and dark, used everywhere in both apps.
 *   --bg --s1 --s2 --s3 (surfaces) --bd --bd2 (borders) --t1 --t2 --t3 (text) --ib/--it (primary button)
 */
import { useColorScheme } from 'react-native';
import { useMode } from './mode';

export const palettes = {
  light: {
    bg: '#FFFFFF', s1: '#F7F7F7', s2: '#F1F1F1', s3: '#E9E9E9', bd: '#ECECEC', bd2: '#DDDDDD',
    t1: '#171717', t2: '#525252', t3: '#6B6B6B', ib: '#171717', it: '#FFFFFF',
    ok: '#15803D', hot: '#B91C1C',
    red: { bg: 'rgba(239,68,68,0.15)', fg: '#B91C1C' }, orange: { bg: 'rgba(249,115,22,0.15)', fg: '#C2410C' }, green: { bg: 'rgba(34,197,94,0.15)', fg: '#15803D' },
    grey: { bg: '#F1F1F1', fg: '#525252' }, blue: { bg: 'rgba(59,130,246,0.15)', fg: '#60A5FA' }
  },
  dark: {
    bg: '#141414', s1: '#1E1E1E', s2: '#262626', s3: '#2E2E2E', bd: '#262626', bd2: '#383838',
    t1: '#EDEDED', t2: '#B5B5B5', t3: '#8F8F8F', ib: '#F5F5F5', it: '#171717',
    ok: '#4ADE80', hot: '#F87171',
    red: { bg: 'rgba(239,68,68,0.15)', fg: '#F87171' }, orange: { bg: 'rgba(249,115,22,0.15)', fg: '#FB923C' }, green: { bg: 'rgba(34,197,94,0.15)', fg: '#4ADE80' },
    grey: { bg: '#262626', fg: '#B5B5B5' }, blue: { bg: 'rgba(59,130,246,0.15)', fg: '#60A5FA' }
  }
};
export type Palette = typeof palettes.light;
export type Tone = 'red' | 'orange' | 'green' | 'grey' | 'blue';

/** brand gradient of the logo */
export const BRAND = ['#F59E0B', '#EA580C'] as const;
export const ACCENT = '#EA580C';
export const DOT = '#F97316';

export const font = { regular: 'Inter_400Regular', medium: 'Inter_500Medium', semibold: 'Inter_600SemiBold', bold: 'Inter_700Bold' } as const;
export const weight = (w: 400 | 500 | 600 | 700) => (w === 700 ? font.bold : w === 600 ? font.semibold : w === 500 ? font.medium : font.regular);

export function useTheme() {
  const scheme = useColorScheme();
  // Profile › Appearance: the phone's setting, or always light / dark
  const mode = useMode();
  const dark = mode === 'system' ? scheme === 'dark' : mode === 'dark';
  return { c: dark ? palettes.dark : palettes.light, dark };
}
