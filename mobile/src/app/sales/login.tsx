/** Sales app · Sign in with your mobile number: a 6-digit code comes on WhatsApp (no password on the phone) */
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, post } from '@/lib/api';
import { COMPANY_NAME } from '@/lib/config';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme';
import { Button, Input, Logo, Txt } from '@/ui/kit';
import { Notice, Page } from '@/ui/layout';
import { t } from '@/lib/i18n';
import { LangSwitch } from '@/ui/LangSwitch';
import type { OtpSent } from '@/ui/CodeEntry';

export default function SalesLogin() {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const { signedOutReason, clearSignedOutReason } = useSession();
  const [mobile, setMobile] = useState('');
  const [busy, setBusy] = useState(false);
  // signed out by the app itself (user made inactive, number shared): the reason shows until they type
  const [error, setError] = useState<string | null>(signedOutReason);
  const digits = mobile.replace(/\D/g, '');
  const valid = /^[6-9]\d{9}$/.test(digits);

  const send = async () => {
    if (!valid) { setError(t('Enter your 10-digit mobile number')); return; }
    setBusy(true); setError(null);
    try {
      const r = await post<OtpSent>('/sales-app/otp', { mobile: digits });
      router.push({ pathname: '/sales/otp', params: { mobile: r.mobile, to: r.maskedTo, dev: r.devCode ?? '' } });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('Could not send the code. Please try again.'));
    } finally { setBusy(false); }
  };

  return (
    <Page header={<View />} pad={24} gap={28} style={{ paddingTop: Math.max(56, ins.top + 16), paddingBottom: Math.max(32, ins.bottom + 16), flexGrow: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Logo size={44} />
        <View>
          <Txt size={17} w={600}>{COMPANY_NAME}</Txt>
          <Txt size={13} color="t3">{t('Sales')}</Txt>
        </View>
      </View>
      <LangSwitch />
      <View style={{ gap: 8, marginTop: 24 }}>
        <Txt size={28} lh={34} w={600} style={{ letterSpacing: -0.56 }} accessibilityRole="header">{t('Sign in')}</Txt>
        <Txt size={15} lh={22} color="t2">{t('Use the mobile number saved on your user or sales person in the ERP. We\'ll send a 6-digit code on WhatsApp.')}</Txt>
      </View>
      <View style={{ gap: 8 }}>
        <Txt size={13} color="t3" nativeID="mobLabel">{t('Mobile number')}</Txt>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ height: 48, borderRadius: 10, backgroundColor: c.s2, paddingHorizontal: 14, justifyContent: 'center' }}>
            <Txt size={16} w={500}>+91</Txt>
          </View>
          <Input accessibilityLabelledBy="mobLabel" accessibilityLabel={t('Mobile number')} value={mobile}
            onChangeText={(v) => { setError(null); clearSignedOutReason(); const d = v.replace(/\D/g, '').slice(0, 10); setMobile(d.length > 5 ? `${d.slice(0, 5)} ${d.slice(5)}` : d); }}
            keyboardType="number-pad" inputMode="numeric" textContentType="telephoneNumber" autoComplete="tel"
            placeholder="98250 47312" maxLength={11} returnKeyType="send" onSubmitEditing={() => void send()}
            invalid={!!error} style={{ flex: 1, letterSpacing: 0.32 }} autoFocus />
        </View>
      </View>
      {error ? <Notice tone="red" icon="alert" text={error} /> : null}
      <Button large primary title={t('Get code on WhatsApp')} icon="whatsapp" loading={busy} disabled={!valid || busy} onPress={() => void send()} />
      <Txt size={12} lh={17} color="t3" center style={{ marginTop: 'auto' }}>{t('Number not accepted? Ask the office to save it on your user in the ERP (Users).')}</Txt>
    </Page>
  );
}
