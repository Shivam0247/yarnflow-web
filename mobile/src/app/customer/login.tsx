/** Customer app · Log in (design: Shree Umiya Yarn · Customer App - Login) */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, post } from '@/lib/api';
import { COMPANY_LEGAL, COMPANY_NAME } from '@/lib/config';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Button, Input, Logo, Txt } from '@/ui/kit';
import { Notice, Page } from '@/ui/layout';
import { t } from '@/lib/i18n';
import { LangSwitch } from '@/ui/LangSwitch';

export type OtpSent = { sent: boolean; mobile: string; channel: 'sms' | 'whatsapp'; maskedTo: string; expiresInSec: number; devCode?: string };

export default function Login() {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const [mobile, setMobile] = useState('');
  const [busy, setBusy] = useState<false | 'sms' | 'whatsapp'>(false);
  // signed out by the app itself (the firm or its party group was blocked): the reason shows until they type
  const { signedOutReason, clearSignedOutReason } = useSession();
  const [error, setError] = useState<string | null>(signedOutReason);
  const digits = mobile.replace(/\D/g, '');
  const valid = /^[6-9]\d{9}$/.test(digits);

  // as the design: once 10 digits are in, the firm registered on the number shows under it
  const [firm, setFirm] = useState<{ mobile: string; name?: string; gstin?: string | null; more?: number; firms?: number; group?: boolean; message?: string } | null>(null);
  useEffect(() => {
    if (!valid) return;
    let alive = true;
    const timer = setTimeout(() => {
      post<{ name: string; gstin: string | null; more: number; firms: number; group: boolean }>('/portal/lookup', { mobile: digits }).then(
        (f) => { if (alive) setFirm({ mobile: digits, ...f }); },
        (e) => { if (alive) setFirm({ mobile: digits, message: e instanceof ApiError ? e.message : t('Could not check this number') }); }
      );
    }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [digits, valid]);

  const send = async (channel: 'sms' | 'whatsapp') => {
    if (!valid) { setError(t('Enter your 10-digit mobile number')); return; }
    setBusy(channel); setError(null);
    try {
      const r = await post<OtpSent>('/portal/otp', { mobile: digits, channel });
      router.push({ pathname: '/customer/otp', params: { mobile: r.mobile, to: r.maskedTo, channel: r.channel, dev: r.devCode ?? '' } });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('Could not send the code. Please try again.'));
    } finally { setBusy(false); }
  };

  return (
    <Page header={<View />} pad={24} gap={28} style={{ paddingTop: Math.max(56, ins.top + 16), paddingBottom: Math.max(32, ins.bottom + 16), flexGrow: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Logo size={44} />
        <View style={{ flex: 1 }}>
          <Txt size={17} w={600}>{COMPANY_NAME}</Txt>
          <Txt size={13} color="t3">{t('Customer portal')}</Txt>
        </View>
      </View>
      <LangSwitch />

      <View style={{ gap: 8, marginTop: 24 }}>
        <Txt size={28} lh={34} w={600} style={{ letterSpacing: -0.56 }} accessibilityRole="header">{t('Log in')}</Txt>
        <Txt size={15} lh={22} color="t2">{t('Use the mobile number registered with your firm. We\'ll send a 6-digit OTP.')}</Txt>
      </View>

      <View style={{ gap: 8 }}>
        <Txt size={13} color="t3" nativeID="mobLabel">{t('Mobile number')}</Txt>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ height: 48, borderRadius: 10, borderWidth: 1, borderColor: 'transparent', backgroundColor: c.s2, paddingHorizontal: 14, justifyContent: 'center' }}>
            <Txt size={16} w={500}>+91</Txt>
          </View>
          <Input
            accessibilityLabelledBy="mobLabel"
            accessibilityLabel={t('Mobile number')}
            value={mobile}
            onChangeText={(t) => { setError(null); clearSignedOutReason(); const d = t.replace(/\D/g, '').slice(0, 10); setMobile(d.length > 5 ? `${d.slice(0, 5)} ${d.slice(5)}` : d); }}
            keyboardType="number-pad" inputMode="numeric" textContentType="telephoneNumber" autoComplete="tel"
            placeholder="98250 47312" maxLength={11} returnKeyType="send" onSubmitEditing={() => void send('sms')}
            invalid={!!error} style={{ flex: 1, letterSpacing: 0.32 }} autoFocus
          />
        </View>
        {valid && !error && firm && firm.mobile === digits && (
          firm.name ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="check" size={15} color={c.ok} stroke={2.25} />
              <Txt size={13} color="t2" numberOfLines={1} style={{ flexShrink: 1 }}>{firm.name}{firm.group ? ` · ${t('{n} firms', { n: firm.firms ?? 0 })}` : firm.more ? ` ${t('+{n} more', { n: firm.more ?? 0 })}` : ''}{firm.gstin ? ` · GSTIN ${firm.gstin}` : ''}</Txt>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="alert" size={15} color={c.hot} stroke={2.25} />
              <Txt size={13} color="hot" numberOfLines={1} style={{ flexShrink: 1 }}>{firm.message}</Txt>
            </View>
          )
        )}
      </View>

      {error ? <Notice tone="red" icon="alert" text={error} /> : null}

      <View style={{ gap: 10 }}>
        <Button large primary title={t('Send OTP')} loading={busy === 'sms'} disabled={!valid || !!busy} onPress={() => void send('sms')} />
        <Button large title={t('Get OTP on WhatsApp')} icon="whatsapp" loading={busy === 'whatsapp'} disabled={!valid || !!busy} onPress={() => void send('whatsapp')} />
      </View>

      <View style={{ marginTop: 'auto', gap: 14, alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Txt size={14} color="t2">{t('New customer?')} </Txt>
          <Pressable accessibilityRole="link" onPress={() => router.push('/customer/kyc')} hitSlop={8}>
            <Txt size={14} w={500} style={{ textDecorationLine: 'underline' }}>{t('Open an account')}</Txt>
          </Pressable>
        </View>
        <Txt size={12} lh={17} color="t3" center style={{ maxWidth: 280 }}>
          {t('By continuing you agree to the Terms of Service and Privacy Policy of {name}.', { name: COMPANY_LEGAL })}
        </Txt>
      </View>
    </Page>
  );
}
