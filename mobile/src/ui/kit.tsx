/**
 * The building blocks of both apps, from the designs' CSS:
 *   .btn (48 px login buttons / 40 px in-app), .inp (48 px, radius 10, --s2), .card (border --bd, radius 12, 14/16 padding),
 *   .tag (22 px, radius 6, red / orange / green), .row (10 px rows with a bottom border), .lg (34 px initials badge),
 *   .ib (40 px icon button), .hh (section head with a link), logo (orange gradient, yarn mark).
 */
import * as Haptics from 'expo-haptics';
import { forwardRef, useId, useState, type ReactNode } from 'react';
import {
  ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type PressableProps, type StyleProp, type TextInputInstance, type TextInputProps, type TextProps, type TextStyle, type ViewStyle
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { BRAND, useTheme, weight, type Tone } from '@/theme';
import { Icon, type IconName } from './Icon';
import { t, tp } from '@/lib/i18n';

/* ------------------------------------------------------------------ text (line height 20 px unless set, as the designs' body) */
type TxtProps = TextProps & { size?: number; w?: 400 | 500 | 600 | 700; color?: 't1' | 't2' | 't3' | 'hot' | 'ok' | 'it'; lh?: number; num?: boolean; center?: boolean };
export function Txt({ size = 14, w = 400, color = 't1', lh, num, center, style, ...rest }: TxtProps) {
  const { c } = useTheme();
  return (
    <Text
      {...rest}
      style={[{ fontFamily: weight(w), fontSize: size, lineHeight: lh ?? (size <= 18 ? 20 : Math.round(size * 1.25)), color: c[color] }, num && { fontVariant: ['tabular-nums'] }, center && { textAlign: 'center' }, style]}
    />
  );
}

/* ------------------------------------------------------------------ logo */
export function Logo({ size = 44 }: { size?: number }) {
  const r = Math.round(size / 4);
  // each logo its own gradient id: on web, screens kept alive in other tabs would otherwise share (and hide) it
  const gid = 'brand' + useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs><LinearGradient id={gid} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={BRAND[0]} /><Stop offset="1" stopColor={BRAND[1]} /></LinearGradient></Defs>
        <Rect width={size} height={size} rx={r} fill={`url(#${gid})`} />
      </Svg>
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
        <Icon name="yarn" size={Math.round(size * 0.55)} color="#fff" stroke={2} />
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ buttons */
type BtnProps = Omit<PressableProps, 'style' | 'children'> & {
  title: string; primary?: boolean; danger?: boolean; /** 48 px (login screens, as the Login design); in-app buttons are 40 px (.btn) */ large?: boolean; icon?: IconName; loading?: boolean; style?: StyleProp<ViewStyle>; flex?: boolean;
};
export function Button({ title, primary, danger, large, icon, loading, disabled, style, flex, onPress, ...rest }: BtnProps) {
  const { c } = useTheme();
  const bg = primary ? c.ib : danger ? c.red.bg : c.s2;
  const fg = primary ? c.it : danger ? c.red.fg : c.t1;
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={(e) => { if (Platform.OS !== 'web') void Haptics.selectionAsync(); onPress?.(e); }}
      style={({ pressed }) => [
        { height: large ? 48 : 40, paddingHorizontal: large ? 16 : 14, borderRadius: 10, backgroundColor: bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: large ? 8 : 7 },
        flex && { flex: 1 }, pressed && { opacity: 0.85 }, off && { opacity: 0.5 }, style
      ]}
      {...rest}>
      {loading ? <ActivityIndicator size="small" color={fg} /> : icon ? <Icon name={icon} size={large ? 17 : 16} color={fg} /> : null}
      <Txt size={large ? 15 : 14} w={500} style={{ color: fg }}>{t(title)}</Txt>
    </Pressable>
  );
}

/** .ib — round-cornered square icon button (notifications, call) */
export function IconButton({ name, onPress, size = 40, label, dot, color, disabled }: { name: IconName; onPress?: () => void; size?: number; label: string; dot?: boolean; color?: string; disabled?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label ? t(label) : undefined} onPress={onPress} disabled={disabled} hitSlop={6}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: 10, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : disabled ? 0.5 : 1 })}>
      <Icon name={name} size={size >= 40 ? 19 : 16} color={color ?? c.t2} />
      {dot && <View style={{ position: 'absolute', top: 9, right: 10, width: 8, height: 8, borderRadius: 4, backgroundColor: '#F97316' }} />}
    </Pressable>
  );
}

/* ------------------------------------------------------------------ inputs */
export const Input = forwardRef<TextInputInstance, TextInputProps & { invalid?: boolean; style?: StyleProp<TextStyle> }>(function Input({ invalid, style, onFocus, onBlur, ...rest }, ref) {
  const { c } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      ref={ref}
      placeholderTextColor={c.t3}
      {...rest}
      style={[{ height: 48, borderRadius: 10, borderWidth: 1, borderColor: invalid ? c.hot : focused ? c.t1 : 'transparent', backgroundColor: c.s2, paddingHorizontal: 14, fontSize: 16, color: c.t1, fontFamily: weight(500), minWidth: 0 },
        Platform.OS === 'web' && ({ outlineStyle: 'none' } as object), style]}
      onFocus={(e) => { setFocused(true); onFocus?.(e); }}
      onBlur={(e) => { setFocused(false); onBlur?.(e); }}
    />
  );
});

export function Field({ label, children, hint, error }: { label: string; children: ReactNode; hint?: string; error?: string | null }) {
  return (
    <View style={{ gap: 8 }}>
      <Txt size={13} color="t3">{t(label)}</Txt>
      {children}
      {error ? <Txt size={13} color="hot">{t(error)}</Txt> : hint ? <Txt size={13} color="t3">{t(hint)}</Txt> : null}
    </View>
  );
}

/* ------------------------------------------------------------------ cards, tags, rows */
export function Card({ children, style, filled, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; filled?: boolean; onPress?: () => void }) {
  const { c } = useTheme();
  const base: ViewStyle = { borderWidth: 1, borderColor: filled ? 'transparent' : c.bd, backgroundColor: filled ? c.s1 : 'transparent', borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, gap: 10 };
  if (onPress) return <Pressable onPress={onPress} style={({ pressed }) => [base, pressed && { opacity: 0.85 }, style]}>{children}</Pressable>;
  return <View style={[base, style]}>{children}</View>;
}

export function Tag({ label, tone = 'grey' }: { label: string; tone?: Tone }) {
  const { c } = useTheme();
  const tc = c[tone];
  return (
    <View style={{ height: 22, paddingHorizontal: 8, borderRadius: 6, backgroundColor: tc.bg, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' }}>
      <Txt size={12} w={500} lh={16} numberOfLines={1} style={{ color: tc.fg }}>{tp(label)}</Txt>
    </View>
  );
}

/** .lg — the 34 px badge at the start of a row: initials, or an icon */
export function Initials({ text, icon, size = 34 }: { text?: string; icon?: IconName; size?: number }) {
  const { c } = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: Math.round(size * 0.26), backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}>
      {icon ? <Icon name={icon} size={17} color={c.t2} /> : <Txt size={13} w={600} color="t2">{text}</Txt>}
    </View>
  );
}

/** .row — a list row with a bottom border */
export function Row({ children, onPress, last, style }: { children: ReactNode; onPress?: () => void; last?: boolean; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  const base: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.bd };
  if (onPress) return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [base, pressed && { opacity: 0.7 }, style]}>{children}</Pressable>;
  return <View style={[base, style]}>{children}</View>;
}

/** .hh — section head: title, and a link on the right */
export function SectionHead({ title, link, onLink }: { title: string; link?: string; onLink?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
      <Txt size={15} w={600}>{t(title)}</Txt>
      {link && <Pressable onPress={onLink} hitSlop={8} accessibilityRole="link"><Txt size={13} w={500} color="t2">{t(link)}</Txt></Pressable>}
    </View>
  );
}

/** label left, value right (detail screens) */
export function KV({ k, v, strong, tone }: { k: string; v: ReactNode; strong?: boolean; tone?: 'hot' | 'ok' }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, paddingVertical: 4 }}>
      <Txt size={13} color="t3">{t(k)}</Txt>
      {typeof v === 'string' || typeof v === 'number'
        ? <Txt size={14} w={strong ? 600 : 500} num color={tone ?? 't1'} style={{ flexShrink: 1, textAlign: 'right' }}>{String(v)}</Txt>
        : v}
    </View>
  );
}

export function Progress({ pct }: { pct: number }) {
  const { c } = useTheme();
  return (
    <View style={{ height: 8, borderRadius: 4, backgroundColor: c.s3, overflow: 'hidden' }}>
      <View style={{ height: 8, width: `${Math.max(0, Math.min(100, pct))}%`, backgroundColor: c.t1 }} />
    </View>
  );
}

/** filter chips (All / Offers / …): the design's .btn shapes, the chosen one as .btn.pr */
export function Segments<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const { c } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} style={{ flexGrow: 0 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(o.value)}
            style={({ pressed }) => ({ height: 32, paddingHorizontal: 12, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.ib : c.s2, opacity: pressed ? 0.85 : 1 })}>
            <Txt size={13} w={500} style={{ color: on ? c.it : c.t2 }} numberOfLines={1}>{o.label}</Txt>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** search box with the magnifier */
export function SearchBox(props: TextInputProps) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.s2, borderRadius: 10, paddingHorizontal: 12, height: 40, gap: 8 }}>
      <Icon name="search" size={17} color={c.t3} />
      <TextInput placeholderTextColor={c.t3} autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" {...props}
        style={[{ flex: 1, fontSize: 15, color: c.t1, fontFamily: weight(400), height: 40 }, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]} />
    </View>
  );
}

export function Divider() {
  const { c } = useTheme();
  return <View style={{ height: 1, backgroundColor: c.bd }} />;
}
