/** Customer app · Profile (design: Profile) */
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, put, qs } from '@/lib/api';
import { useLockSetting } from '@/lib/appLock';
import { mobile, rupees } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { useTheme } from '@/theme';
import { setMode, useMode, type Mode } from '@/theme/mode';
import { ChoiceSheet, IB, T } from '@/ui/d';
import { Icon, type IconName } from '@/ui/Icon';
import { Txt } from '@/ui/kit';
import { ConfirmSheet, ErrorView, Loading, Notice, Page } from '@/ui/layout';
import { LANGS, setLang, t, useLang, type Lang } from '@/lib/i18n';

export type Prefs = { alerts: boolean; language: string; savedYarns: { itemId: number; brandId?: number | null; grade: string | null }[] };
type Profile = {
  code: string | null; name: string; contactPerson: string | null; mobile: string | null; gstin: string | null; pan: string | null; city: string | null;
  creditLimit: number; creditDays: number; broker: string | null; groupName: string | null; groupPath: string | null; salesPerson: string | null; salesPhone: string | null;
  files: number; kycVerified: boolean; addresses: number; savedYarns: number; prefs: Prefs; signedInWith: string;
  office: { name: string; phone: string | null; email: string | null; whatsapp: string | null };
};
const tel = (m: string) => `+91${m.replace(/\D/g, '').slice(-10)}`;
const wa = (m: string) => `https://wa.me/91${m.replace(/\D/g, '').slice(-10)}`;
const ini = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

function Li({ icon, label, value, onPress, right, hot, last }: { icon: IconName; label: string; value?: string; onPress?: () => void; right?: React.ReactNode; hot?: boolean; last?: boolean }) {
  const { c, dark } = useTheme();
  const red = dark ? '#F87171' : '#B91C1C';
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.bd, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={16} color={hot ? red : c.t2} /></View>
      <Txt w={hot ? 500 : 400} style={{ flex: 1, color: hot ? red : c.t1 }}>{t(label)}</Txt>
      {right ?? (value ? <Txt size={13} color="t3">{t(value)}</Txt> : null)}
    </Pressable>
  );
}
const SecH = ({ title }: { title: string }) => <Txt size={11} lh={16} w={600} color="t3" style={{ letterSpacing: 0.66, paddingHorizontal: 2 }}>{t(title)}</Txt>;

export default function ProfileTab() {
  const ins = useSafeAreaInsets();
  const { c } = useTheme();
  const { account, customer, signOut } = useSession();
  const { data: p, error, loading, reload } = useApi<Profile>(account ? `/portal/profile${qs({ accountId: account.id })}` : null);
  const [alerts, setAlerts] = useState<boolean | null>(null);
  const lock = useLockSetting();
  const [sheet, setSheet] = useState<'lang' | 'theme' | 'help' | 'out' | null>(null);
  const mode = useMode();
  const [msg, setMsg] = useState<string | null>(null);
  const on = alerts ?? p?.prefs.alerts ?? true;

  const toggleAlerts = async () => {
    if (!account) return;
    const next = !on;
    setAlerts(next); setMsg(null);
    try { await put(`/portal/prefs${qs({ accountId: account.id })}`, { alerts: next }); }
    catch (e) { setAlerts(!next); setMsg(e instanceof ApiError ? e.message : t('Could not save. Please try again.')); }
  };
  // the language of this phone (the tabs save it with the firm's preferences, for its notifications)
  const lang = useLang();
  const pickLang = (k: Lang) => { void setLang(k); };
  const helpItems = p ? [
    ...(p.office.phone ? [{ key: 'call', label: t('Call {name}', { name: p.office.name }), sub: mobile(p.office.phone) }] : []),
    ...(p.office.whatsapp ? [{ key: 'wa', label: t('WhatsApp the office'), sub: mobile(p.office.whatsapp) }] : []),
    ...(p.office.email ? [{ key: 'mail', label: t('Email the office'), sub: p.office.email }] : [])
  ] : [];

  return (
    <Page header={<View />} style={{ paddingTop: Math.max(44, ins.top + 8) }} gap={14}>
      {loading && !p ? <Loading /> : error && !p ? <ErrorView error={error} onRetry={reload} /> : p ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}><Txt size={22} lh={28} w={500} color="t2">{p.name.charAt(0).toUpperCase()}</Txt></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt size={20} lh={26} w={600} numberOfLines={1}>{p.name}</Txt>
              <Txt size={13} color="t3" numberOfLines={1}>{[p.contactPerson, `+91 ${mobile(customer?.mobile ?? p.signedInWith)}`].filter(Boolean).join(' · ')}</Txt>
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
                {p.code ? <T tone="gray" label={p.code} /> : null}
                <T tone={p.kycVerified ? 'green' : 'orange'} label={t(p.kycVerified ? 'KYC verified' : 'KYC pending')} />
              </View>
            </View>
          </View>

          <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, gap: 8 }}>
            {[['Credit limit', p.creditLimit ? `${rupees(p.creditLimit)}${p.creditDays ? ` · ${t('{n} days', { n: p.creditDays })}` : ''}` : '—'], ['GSTIN', p.gstin ?? '—'], ['Broker', p.broker ?? '—']].map(([k, v]) => (
              <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, minHeight: 22 }}><Txt color="t3">{t(k)}</Txt><Txt num style={{ flexShrink: 1, textAlign: 'right' }}>{v}</Txt></View>
            ))}
          </View>

          {p.salesPerson ? (
            <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}><Txt w={500} color="t2">{ini(p.salesPerson)}</Txt></View>
              <View style={{ flex: 1, minWidth: 0 }}><Txt size={12} color="t3">{t('Your sales contact')}</Txt><Txt w={500}>{p.salesPerson}</Txt></View>
              {p.salesPhone ? (
                <>
                  <IB icon="whatsapp" label={t('WhatsApp {name}', { name: p.salesPerson })} dim onPress={() => void Linking.openURL(wa(p.salesPhone!))} />
                  <IB icon="phone" label={t('Call {name}', { name: p.salesPerson })} dark onPress={() => void Linking.openURL(`tel:${tel(p.salesPhone!)}`)} />
                </>
              ) : null}
            </View>
          ) : null}

          {msg ? <Notice tone="red" icon="alert" text={msg} /> : null}
          {lock.msg ? <Notice tone="orange" icon="lock" text={lock.msg} /> : null}

          <SecH title="ACCOUNT" />
          <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12 }}>
            <Li icon="shield" label="KYC & documents" value={t(p.files === 1 ? '{n} file' : '{n} files', { n: p.files })} onPress={() => router.push('/customer/documents')} />
            <Li icon="pin" label="Delivery addresses" value={String(p.addresses)} onPress={() => router.push('/customer/addresses')} />
            <Li icon="heart" label="Saved yarns" value={String(p.savedYarns)} onPress={() => router.push('/customer/yarns')} last />
          </View>

          <SecH title="SETTINGS" />
          <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12 }}>
            <Li icon="bell" label="WhatsApp & SMS alerts" onPress={() => void toggleAlerts()} value={on ? 'On' : 'Off'} />
            {lock.shown ? <Li icon="lock" label="App lock" value={lock.on ? 'On' : 'Off'} onPress={() => void lock.toggle()} /> : null}
            <Li icon="language" label="Language" value={LANGS.find((x) => x.key === lang)?.label ?? 'English'} onPress={() => setSheet('lang')} />
            <Li icon="theme" label="Appearance" value={mode === 'dark' ? 'Dark' : mode === 'light' ? 'Light' : 'System'} onPress={() => setSheet('theme')} />
            <Li icon="help" label="Help & support" onPress={() => setSheet('help')} />
            {(customer?.accounts.length ?? 0) > 1 ? <Li icon="building" label="Switch firm" value={String(customer!.accounts.length)} onPress={() => router.push('/customer/firm')} /> : null}
            <Li icon="logout" label="Log out" hot onPress={() => setSheet('out')} last />
          </View>
        </>
      ) : null}

      <ChoiceSheet<Mode> visible={sheet === 'theme'} title={t('Appearance')} value={mode} onClose={() => setSheet(null)} onPick={(m) => { void setMode(m); setSheet(null); }}
        items={[{ key: 'system', label: t('Same as the phone') }, { key: 'light', label: t('Light') }, { key: 'dark', label: t('Dark') }]} />
      <ChoiceSheet<Lang> visible={sheet === 'lang'} title="Language" items={LANGS.map((l) => ({ key: l.key, label: l.label }))} value={lang} onPick={pickLang} onClose={() => setSheet(null)} />
      <ChoiceSheet visible={sheet === 'help'} title="Help & support" items={helpItems} value={null} onClose={() => setSheet(null)}
        onPick={(k) => { if (!p) return; void Linking.openURL(k === 'call' ? `tel:${tel(p.office.phone!)}` : k === 'wa' ? wa(p.office.whatsapp!) : `mailto:${p.office.email}`); }} />
      <ConfirmSheet visible={sheet === 'out'} title={t('Log out?')} text={t('You will need an OTP on this mobile number to sign in again.')} confirm={t('Log out')} danger
        onConfirm={() => { setSheet(null); void signOut(); }} onClose={() => setSheet(null)} />
    </Page>
  );
}
