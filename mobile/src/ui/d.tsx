/**
 * The design files' own CSS classes as components, so every screen is written the way its design is:
 *   .hdr (44/16/12 header)  .ib  .lg  .seg  .tag (22 px) / .tag small (20 px)  .dot  .pc (pill chip)  .gp (grade pill)
 *   .card  .kv  .bar (bottom action bar 12/16/28)  .sec (numbered step head)  .sw (switch)
 */
import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { sheetPanel, useSide } from './frame';
import { useTheme } from '@/theme';
import { Icon, type IconName } from './Icon';
import { Txt } from './kit';
import { t, tp } from '@/lib/i18n';

/** header frame: padding 44 16 12 (the status bar is inside the 44), optional bottom border */
export function Hdr({ children, border = true, gap = 12, column, style }: { children: ReactNode; border?: boolean; gap?: number; column?: boolean; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const side = useSide(16);
  return (
    <View style={[{ paddingTop: Math.max(ins.top, 36) + 8, paddingHorizontal: side, paddingBottom: 12, gap, backgroundColor: c.bg },
      column ? { flexDirection: 'column' } : { flexDirection: 'row', alignItems: 'center' },
      border && { borderBottomWidth: 1, borderBottomColor: c.bd }, style]}>
      {children}
    </View>
  );
}

/** .ib: 40 px square icon button, s2 background (color t1 for back / actions, t2 for the bell) */
export function IB({ icon, label, onPress, dot, badge, dim, size = 40, dark }: { icon: IconName; label: string; onPress?: () => void; dot?: boolean; badge?: number; dim?: boolean; size?: number; dark?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t(label)} onPress={onPress} hitSlop={6}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: 10, backgroundColor: dark ? c.ib : c.s2, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}>
      <Icon name={icon} size={size >= 40 ? 19 : 16} color={dark ? c.it : dim ? c.t2 : c.t1} />
      {dot && <View style={{ position: 'absolute', top: 9, right: 10, width: 8, height: 8, borderRadius: 4, backgroundColor: '#F97316' }} />}
      {!!badge && (
        <View style={{ position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18, paddingHorizontal: 5, borderRadius: 9, backgroundColor: c.ib, borderWidth: 2, borderColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
          <Txt size={11} w={600} lh={14} style={{ color: c.it }}>{String(badge)}</Txt>
        </View>
      )}
    </Pressable>
  );
}

/** .lg: the letter badge (32/r8 in the Customer app, 34/r9 in the Sales app, 36/r9 on Confirm) */
export function Lg({ text, size = 32, icon }: { text?: string; size?: number; icon?: IconName }) {
  const { c } = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size >= 34 ? 9 : 8, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}>
      {icon ? <Icon name={icon} size={16} color={c.t2} /> : <Txt size={size >= 36 ? 14 : 13} w={600} color="t2">{text}</Txt>}
    </View>
  );
}

/** tags: tone colours as the designs' t-orange / t-red / t-green / t-blue / t-gray */
export type TagTone = 'orange' | 'red' | 'green' | 'blue' | 'gray';
export function T({ label, tone, small }: { label: string; tone: TagTone; small?: boolean }) {
  const { c, dark } = useTheme();
  const map: Record<TagTone, { bg: string; fg: string }> = small
    ? { orange: { bg: 'rgba(234,88,12,0.12)', fg: '#C2410C' }, green: { bg: 'rgba(22,163,74,0.12)', fg: '#15803D' }, red: { bg: 'rgba(220,38,38,0.12)', fg: '#B91C1C' }, gray: { bg: c.s2, fg: c.t2 }, blue: { bg: 'rgba(59,130,246,0.15)', fg: '#2563EB' } }
    : { orange: { bg: 'rgba(249,115,22,0.15)', fg: dark ? '#FB923C' : '#C2410C' }, red: { bg: 'rgba(239,68,68,0.15)', fg: dark ? '#F87171' : '#B91C1C' }, green: { bg: 'rgba(34,197,94,0.15)', fg: dark ? '#4ADE80' : '#15803D' },
        blue: { bg: 'rgba(59,130,246,0.15)', fg: '#60A5FA' }, gray: { bg: c.s2, fg: c.t2 } };
  const tc = map[tone];
  return (
    <View style={{ height: small ? 20 : 22, paddingHorizontal: small ? 7 : 8, borderRadius: small ? 5 : 6, backgroundColor: tc.bg, justifyContent: 'center', alignSelf: 'flex-start' }}>
      <Txt size={small ? 11 : 12} w={small ? 600 : 500} lh={small ? 14 : 16} numberOfLines={1} style={{ color: tc.fg }}>{tp(label)}</Txt>
    </View>
  );
}

/** .dot: 8 px colour dot + text (aging legends) */
export function Dot({ color, children, size = 12 }: { color: string; children: ReactNode; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      <Txt size={size} color="t2" num>{children}</Txt>
    </View>
  );
}

/** .seg: segmented tabs on s1 (Active 3 · Delivered 8 · All 12) */
export function Seg<K extends string>({ value, items, onChange, fill, fs = 14 }: { value: K; items: { key: K; label: string; count?: number | string }[]; onChange: (k: K) => void;
  /** the My saudas style: the chosen tab filled s3 (others: raised white with a shadow) */ fill?: boolean;
  /** label size: 14 in the Customer app, 13 in the Sales app (its count 11) */ fs?: number }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: c.s1, borderRadius: 10, padding: 3, gap: 2 }}>
      {items.map((it) => {
        const on = it.key === value;
        return (
          <Pressable key={it.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(it.key)}
            style={[{ flex: 1, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 },
              on && (fill ? { backgroundColor: c.s3 } : { backgroundColor: c.bg, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 })]}>
            <Txt size={fs} w={on ? (fill ? 500 : 600) : 400} color={on ? 't1' : 't3'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t(it.label)}</Txt>
            {it.count !== undefined && (
              <View style={{ height: fs < 14 ? 16 : 18, paddingHorizontal: fs < 14 ? 5 : 6, borderRadius: 6, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}>
                <Txt size={fs < 14 ? 11 : 12} lh={fs < 14 ? 15 : 16} color="t2">{String(it.count)}</Txt>
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

/** .pc: horizontally scrolling pill chips (Reliance 14 · Welknown 9 …) */
export function Pills({ items, value, onChange }: { items: { key: string; label: string; n?: string | number }[]; value: string; onChange: (k: string) => void }) {
  const { c } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 6 }}>
      {items.map((p) => {
        const on = p.key === value;
        return (
          <Pressable key={p.key} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onChange(p.key)}
            style={{ height: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1, borderColor: on ? c.ib : c.bd, backgroundColor: on ? c.ib : c.bg, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Txt size={14} w={500} style={{ color: on ? c.it : c.t2 }}>{p.label}</Txt>
            {p.n !== undefined && <Txt size={12} w={500} style={{ color: on ? c.it : c.t3, opacity: on ? 0.7 : 1 }}>{String(p.n)}</Txt>}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** .gp: grade pills (A+ · A1 · A2 …), the chosen one outlined */
export function GradePills({ grades, value, onChange }: { grades: string[]; value: string; onChange: (g: string) => void }) {
  const { c } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1, minWidth: 0 }} contentContainerStyle={{ gap: 6 }}>
      {grades.map((g) => {
        const on = g === value;
        return (
          <Pressable key={g} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onChange(g)}
            style={{ height: 30, minWidth: 44, paddingHorizontal: 12, borderRadius: 8, borderWidth: on ? 2 : 1, borderColor: on ? c.t1 : c.bd, backgroundColor: on ? c.s2 : c.bg, alignItems: 'center', justifyContent: 'center' }}>
            <Txt size={13} w={600} style={{ color: on ? c.t1 : c.t2 }}>{g}</Txt>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** .card: 1 px border, radius 12, padding 14/16 */
export function Box({ children, style, gap = 12, pad = [14, 16], onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number; pad?: [number, number]; onPress?: () => void }) {
  const { c } = useTheme();
  const base: ViewStyle = { borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: pad[0], paddingHorizontal: pad[1], gap };
  if (onPress) return <Pressable onPress={onPress} style={({ pressed }) => [base, pressed && { opacity: 0.85 }, style]}>{children}</Pressable>;
  return <View style={[base, style]}>{children}</View>;
}

/** .kv: label (t3) left, value right */
export function KV({ k, v, bold, strike, tone, size = 14 }: { k: ReactNode; v: ReactNode; bold?: boolean; strike?: boolean; tone?: 'ok' | 'hot' | 't3'; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      {typeof k === 'string' ? <Txt size={size} w={bold ? 600 : 400} color={bold ? 't1' : 't3'} style={{ flexShrink: 1 }}>{t(k)}</Txt> : k}
      {typeof v === 'string' ? <Txt size={size} w={bold ? 600 : 400} num color={tone ?? 't1'} style={[{ textAlign: 'right', flexShrink: 1 }, strike && { textDecorationLine: 'line-through' }]}>{v}</Txt> : v}
    </View>
  );
}

/** bottom action bar: padding 12 16 28, top border */
export function Bar({ children, gap = 14 }: { children: ReactNode; gap?: number }) {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const side = useSide(16);
  return (
    <View style={{ paddingTop: 12, paddingHorizontal: side, paddingBottom: Math.max(28, ins.bottom + 12), borderTopWidth: 1, borderTopColor: c.bd, flexDirection: 'row', alignItems: 'center', gap, backgroundColor: c.bg }}>
      {children}
    </View>
  );
}

/** .sec: numbered step head ("1  Grade ……… 6 grades · scroll for more") */
export function Step({ n, title, note }: { n?: number; title: string; note?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {n !== undefined && (
          <View style={{ width: 20, height: 20, borderRadius: 6, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}>
            <Txt size={11} w={600} lh={14} color="t2">{String(n)}</Txt>
          </View>
        )}
        <Txt size={15} w={600}>{title}</Txt>
      </View>
      {note ? <Txt size={12} color="t3" numberOfLines={1} style={{ flexShrink: 1 }}>{note}</Txt> : null}
    </View>
  );
}

/** .sw: the switch (40×24) */
export function Switch({ on }: { on: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ width: 40, height: 24, borderRadius: 12, backgroundColor: on ? c.ib : c.s3 }}>
      <View style={{ position: 'absolute', top: 3, left: on ? 19 : 3, width: 18, height: 18, borderRadius: 9, backgroundColor: on ? c.it : '#fff' }} />
    </View>
  );
}

/** a thin rule */
export function Rule() {
  const { c } = useTheme();
  return <View style={{ height: 1, backgroundColor: c.bd }} />;
}

/** ▲ 2.00 (green) / ▼ 1.50 (red), as text, as the designs write it */
export function Chg({ v, size = 12 }: { v: number | null | undefined; size?: number }) {
  if (!v || Math.abs(v) < 0.005) return null;
  return <Txt size={size} w={500} num color={v > 0 ? 'ok' : 'hot'}>{v > 0 ? '▲ ' : '▼ '}{Math.abs(v).toFixed(2)}</Txt>;
}

/** a bottom sheet of choices (radio rows), for the design's selects and pickers */
export function ChoiceSheet<K extends string | number>({ visible, title, items, value, onPick, onClose }: {
  visible: boolean; title: string; items: { key: K; label: string; sub?: string }[]; value: K | null; onPick: (k: K) => void; onClose: () => void }) {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel={t('Close')} />
        <View style={{ ...sheetPanel, backgroundColor: c.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 10, paddingHorizontal: 16, paddingBottom: Math.max(28, ins.bottom + 12), gap: 12, maxHeight: '80%' }}>
          <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: c.bd2, alignSelf: 'center' }} />
          <Txt size={18} w={600}>{t(title)}</Txt>
          <ScrollView contentContainerStyle={{ gap: 8 }}>
            {items.map((it) => {
              const on = it.key === value;
              return (
                <Pressable key={String(it.key)} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => { onPick(it.key); onClose(); }}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: on ? c.t1 : c.bd, backgroundColor: on ? c.s1 : c.bg }}>
                  <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: on ? 5 : 1.5, borderColor: on ? c.t1 : c.bd2 }} />
                  <View style={{ flex: 1 }}><Txt w={on ? 600 : 500}>{t(it.label)}</Txt>{it.sub ? <Txt size={12} color="t3">{t(it.sub)}</Txt> : null}</View>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** .sel: 34 px s2 select (r8, 13 px) that opens a ChoiceSheet */
export function Sel<K extends string | number>({ title, items, value, onChange, style, height = 34 }: {
  title: string; items: { key: K; label: string; sub?: string }[]; value: K; onChange: (k: K) => void; style?: StyleProp<ViewStyle>; height?: number }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const cur = items.find((i) => i.key === value);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={t(title)} onPress={() => setOpen(true)}
        style={[{ height, borderRadius: height > 40 ? 10 : 8, backgroundColor: c.s2, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 }, style]}>
        <Txt size={height > 40 ? 15 : 13} numberOfLines={1} style={{ flex: 1 }}>{t(cur?.label ?? '')}</Txt>
        <Icon name="down" size={14} color={c.t3} />
      </Pressable>
      <ChoiceSheet visible={open} title={title} items={items} value={value} onPick={onChange} onClose={() => setOpen(false)} />
    </>
  );
}
