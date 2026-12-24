/** Page frame, headers, loading / error / empty states, the bottom tab bar and a confirm sheet. */
import { router } from 'expo-router';
import { TabList, TabSlot, TabTrigger, Tabs as HeadlessTabs } from 'expo-router/ui';
import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, View, useWindowDimensions, type PressableProps, type StyleProp, type ViewStyle
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme';
import { InTabs, MAX_W, sheetPanel, useInTabs, useSide } from './frame';
import type { ApiError } from '@/lib/api';
import { Icon, type IconName } from './Icon';
import { Button, IconButton, Input, Logo, Txt } from './kit';
import { t } from '@/lib/i18n';

/** a screen: safe area, optional scroll with pull-to-refresh, design padding 16 and 18 px gaps */
export function Page({ children, header, footer, scroll = true, refreshing, onRefresh, pad = 16, gap = 18, style }: {
  children: ReactNode; header?: ReactNode; footer?: ReactNode; scroll?: boolean; refreshing?: boolean; onRefresh?: () => void; pad?: number; gap?: number; style?: StyleProp<ViewStyle>;
}) {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const side = useSide(pad);
  // a screen with neither a footer nor the tab bar under it keeps its last line above the phone's own buttons
  const inTabs = useInTabs();
  const bottom = footer || inTabs ? 0 : ins.bottom;
  return (
    // the app is drawn edge to edge (Android too): the keyboard is made room for the same way on both
    <KeyboardAvoidingView behavior={Platform.OS === 'web' ? undefined : 'padding'} style={{ flex: 1, backgroundColor: c.bg }}>
      {header ?? <View style={{ height: ins.top }} />}
      {scroll ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={[{ paddingTop: pad, paddingHorizontal: side, gap, paddingBottom: pad + (footer ? 0 : 8) + bottom }, style]}
          keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={c.t3} /> : undefined}>
          {children}
        </ScrollView>
      ) : <View style={[{ flex: 1, width: '100%', maxWidth: MAX_W + 2 * pad, alignSelf: 'center', paddingBottom: bottom }, style]}>{children}</View>}
      {footer}
    </KeyboardAvoidingView>
  );
}

/** the design's header (Sales home): padding 44/16/12, 36 px logo, 15 px title, 12 px grey subtitle, .ib on the right */
function HeaderFrame({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: Math.max(ins.top, 36) + 8, paddingHorizontal: useSide(16), paddingBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: c.bd, backgroundColor: c.bg }}>
      {children}
    </View>
  );
}
function HeaderText({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Txt size={15} w={600} numberOfLines={1} accessibilityRole="header">{title}</Txt>
      {subtitle ? <Txt size={12} color="t3" numberOfLines={1}>{subtitle}</Txt> : null}
    </View>
  );
}

/** tab screens: logo, title, subtitle, action (the Sales home header) */
export function BrandHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return <HeaderFrame><Logo size={36} /><HeaderText title={title} subtitle={subtitle} />{right}</HeaderFrame>;
}
export const TitleHeader = BrandHeader;

/** inner screens: the same header with a square back button (.ib) in place of the logo */
export function BackHeader({ title, subtitle, right, onBack }: { title: string; subtitle?: string; right?: ReactNode; onBack?: () => void }) {
  return (
    <HeaderFrame>
      <IconButton name="left" size={36} label={t('Back')} onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))} />
      <HeaderText title={title} subtitle={subtitle} />
      {right}
    </HeaderFrame>
  );
}

/** a sticky bottom bar for the main action of a screen */
export function Footer({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const side = useSide(16);
  return <View style={{ paddingHorizontal: side, paddingTop: 12, paddingBottom: Math.max(ins.bottom, 12), borderTopWidth: 1, borderTopColor: c.bd, backgroundColor: c.bg, gap: 8 }}>{children}</View>;
}

export function Loading({ label }: { label?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ paddingVertical: 48, alignItems: 'center', gap: 10 }}>
      <ActivityIndicator color={c.t3} />
      <Txt size={13} color="t3">{label ?? t('Loading…')}</Txt>
    </View>
  );
}

export function ErrorView({ error, onRetry }: { error: ApiError | Error | string; onRetry?: () => void }) {
  const msg = typeof error === 'string' ? error : error.message;
  const off = typeof error === 'object' && 'offline' in error && (error as ApiError).offline;
  return (
    <View style={{ paddingVertical: 40, paddingHorizontal: 12, alignItems: 'center', gap: 12 }}>
      <Icon name="alert" size={28} />
      <Txt size={15} w={600} center>{t(off ? 'Cannot reach the server' : 'Could not load this')}</Txt>
      <Txt size={13} color="t2" center style={{ maxWidth: 300 }}>{msg}</Txt>
      {onRetry && <Button title={t('Try again')} icon="refresh" onPress={onRetry} />}
    </View>
  );
}

export function Empty({ icon = 'file', title, text, action }: { icon?: IconName; title: string; text?: string; action?: ReactNode }) {
  return (
    <View style={{ paddingVertical: 40, paddingHorizontal: 12, alignItems: 'center', gap: 8 }}>
      <Icon name={icon} size={28} />
      <Txt size={15} w={600} center>{title}</Txt>
      {text ? <Txt size={13} color="t2" center style={{ maxWidth: 300 }}>{text}</Txt> : null}
      {action}
    </View>
  );
}

/** a small coloured message box (errors after an action, notes) */
export function Notice({ tone = 'grey', text, icon }: { tone?: 'red' | 'orange' | 'green' | 'grey'; text: string; icon?: IconName }) {
  const { c } = useTheme();
  const t = c[tone];
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: t.bg, borderRadius: 10, padding: 12 }}>
      {icon && <Icon name={icon} size={16} color={t.fg} />}
      <Txt size={13} style={{ color: t.fg, flex: 1 }}>{text}</Txt>
    </View>
  );
}

/* ------------------------------------------------------------------ tab bar (Sales design: 76 px, pill behind the active icon)
 * Built on Expo Router's headless tabs: each tab keeps its place and scroll while you switch, on phones and web. */
export type TabDef = { name: string; href: string; label: string; icon: IconName; badge?: number };

type TabButtonProps = PressableProps & { isFocused?: boolean; tab: TabDef };
// React 19: TabTrigger's ref arrives as an ordinary prop and goes on to the Pressable with the rest
function TabButton({ isFocused, tab, ...rest }: TabButtonProps) {
  const { c } = useTheme();
  const on = !!isFocused;
  const narrow = useWindowDimensions().width < 360;
  return (
    <Pressable {...rest} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t(tab.label)}
      style={{ flex: 1, alignItems: 'center', gap: 3, minWidth: 0 }}>
      <View style={{ width: 48, height: 30, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.s2 : 'transparent' }}>
        <Icon name={tab.icon} size={20} color={on ? c.t1 : c.t3} />
        {!!tab.badge && (
          <View style={{ position: 'absolute', top: -4, right: 6, minWidth: 16, height: 16, paddingHorizontal: 4, borderRadius: 8, backgroundColor: '#EA580C', alignItems: 'center', justifyContent: 'center' }}>
            <Txt size={10} w={600} lh={16} style={{ color: '#fff' }}>{tab.badge > 99 ? '99+' : String(tab.badge)}</Txt>
          </View>
        )}
      </View>
      {/* six tabs on a narrow phone: the label shrinks to fit instead of being cut */}
      <Txt size={narrow ? 9.5 : 10.5} lh={14} w={on ? 600 : 500} color={on ? 't1' : 't3'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t(tab.label)}</Txt>
    </Pressable>
  );
}

/** a tabs layout: the screens, then the design's tab bar */
export function TabsLayout({ tabs, padH = 2 }: { tabs: TabDef[]; padH?: number }) {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const side = useSide(padH);
  return (
    <HeadlessTabs style={{ flex: 1, backgroundColor: c.bg }}>
      <InTabs.Provider value><TabSlot style={{ flex: 1 }} /></InTabs.Provider>
      <TabList asChild>
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', alignItems: 'flex-start', height: 76 + ins.bottom, paddingTop: 8, paddingHorizontal: side, paddingBottom: 14 + ins.bottom, borderTopWidth: 1, borderTopColor: c.bd, backgroundColor: c.bg }}>
          {tabs.map((t) => (
            <TabTrigger key={t.name} name={t.name} href={t.href as never} asChild>
              <TabButton tab={t} />
            </TabTrigger>
          ))}
        </View>
      </TabList>
    </HeadlessTabs>
  );
}

/** the same tab bar on a screen pushed over the tabs (the designs keep it on e.g. Track): tapping goes back to that tab */
export function StaticTabBar({ tabs, active, padH = 2 }: { tabs: TabDef[]; active: string; padH?: number }) {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const side = useSide(padH);
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', alignItems: 'flex-start', height: 76 + ins.bottom, paddingTop: 8, paddingHorizontal: side, paddingBottom: 14 + ins.bottom, borderTopWidth: 1, borderTopColor: c.bd, backgroundColor: c.bg }}>
      {tabs.map((t) => <TabButton key={t.name} tab={t} isFocused={t.name === active} onPress={() => router.dismissTo(t.href as never)} />)}
    </View>
  );
}

/* ------------------------------------------------------------------ confirm sheet (works the same on phones and web) */
type SheetProps = {
  visible: boolean; title: string; text?: string; confirm: string; danger?: boolean; reason?: boolean; reasonPlaceholder?: string; reasonRequired?: boolean;
  busy?: boolean; error?: string | null; onConfirm: (reason: string) => void; onClose: () => void;
};
export function ConfirmSheet(props: SheetProps) {
  return (
    <Modal visible={props.visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={props.onClose}>
      {/* the body mounts each time the sheet opens, so a reason typed earlier never carries over */}
      {props.visible ? <SheetBody {...props} /> : null}
    </Modal>
  );
}
function SheetBody({ title, text, confirm, danger, reason, reasonPlaceholder, reasonRequired, busy, error, onConfirm, onClose }: SheetProps) {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const [r, setR] = useState('');
  const need = reason && reasonRequired && !r.trim();
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'web' ? undefined : 'padding'} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }}>
      <Pressable style={{ flex: 1 }} onPress={busy ? undefined : onClose} accessibilityLabel="Close" />
      <View style={{ ...sheetPanel, backgroundColor: c.bg, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 20, paddingBottom: Math.max(ins.bottom, 16) + 4, gap: 14 }}>
        <Txt size={18} w={600}>{title}</Txt>
        {text ? <Txt size={14} color="t2" lh={21}>{text}</Txt> : null}
        {reason && <Input value={r} onChangeText={setR} placeholder={reasonPlaceholder ?? t('Reason')} multiline style={{ height: 88, paddingTop: 12, textAlignVertical: 'top' }} maxLength={240} autoFocus />}
        {error ? <Notice tone="red" text={error} /> : null}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title={t('Back')} onPress={onClose} disabled={busy} flex />
          <Button title={confirm} primary={!danger} danger={danger} loading={busy} disabled={!!need} onPress={() => onConfirm(r.trim())} flex />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

export { IconButton };
