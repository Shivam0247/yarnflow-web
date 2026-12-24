/** Both apps · Enter the 6-digit code sent to the mobile (SMS or WhatsApp), with resend after 30 seconds */
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, TextInput, View, type TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '@/lib/api';
import { useTheme, weight } from '@/theme';
import { mobile } from '@/lib/format';
import { IB } from '@/ui/d';
import { Icon } from '@/ui/Icon';
import { Button, Txt } from '@/ui/kit';
import { Notice, Page } from '@/ui/layout';
import { COMPANY_NAME } from '@/lib/config';
import { t } from '@/lib/i18n';

const WAIT = 30;
const company = COMPANY_NAME;

export type OtpSent = { sent: boolean; mobile: string; channel: 'sms' | 'whatsapp'; maskedTo: string; expiresInSec: number; devCode?: string };

export function CodeEntry({ p, verifyCode, sendAgain, sms = true }: {
  p: { mobile: string; to?: string; channel?: string; dev?: string };
  /** check the code and sign in (throws the server's message) */
  verifyCode: (code: string) => Promise<void>;
  sendAgain: (channel: 'sms' | 'whatsapp') => Promise<OtpSent>;
  /** offer a new code by SMS too (the Customer app) */
  sms?: boolean;
}) {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const [code, setCode] = useState('');
  const [to, setTo] = useState(p.to ?? '');
  const [channel, setChannel] = useState(p.channel === 'sms' ? 'sms' : 'whatsapp');
  const [dev, setDev] = useState(p.dev ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState(WAIT);
  const [resending, setResending] = useState<false | 'sms' | 'whatsapp'>(false);
  const input = useRef<TextInputInstance>(null);

  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const verify = async (value: string) => {
    if (value.length !== 6 || busy) return;
    setBusy(true); setError(null);
    try {
      await verifyCode(value);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('Could not check the code. Please try again.'));
      setCode('');
      input.current?.focus();
    } finally { setBusy(false); }
  };

  const resend = async (channel: 'sms' | 'whatsapp') => {
    setResending(channel); setError(null);
    try {
      const r = await sendAgain(channel);
      setTo(r.maskedTo); setChannel(r.channel); setDev(r.devCode ?? ''); setLeft(WAIT); setCode('');
      input.current?.focus();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('Could not send a new code.'));
    } finally { setResending(false); }
  };

  const full = `+91 ${mobile(p.mobile)}`;
  return (
    <Page header={<View />} pad={24} gap={28} style={{ paddingTop: Math.max(48, ins.top + 16), paddingBottom: Math.max(32, ins.bottom + 16), flexGrow: 1 }}>
      <IB icon="left" label={t('Back')} onPress={() => router.back()} />
      <View style={{ gap: 8 }}>
        <Txt size={28} lh={34} w={600} style={{ letterSpacing: -0.56 }} accessibilityRole="header">{t('Enter OTP')}</Txt>
        <Txt size={15} lh={22} color="t2" accessibilityLabel={t(channel === 'sms' ? 'Sent by SMS to {to}' : 'Sent on WhatsApp to {to}', { to: to || full })}>
          {t('Sent to {to}', { to: full })} · <Txt size={15} lh={22} w={500} style={{ textDecorationLine: 'underline' }} onPress={() => router.back()} accessibilityRole="link">{t('Change')}</Txt>
        </Txt>
      </View>

      <Pressable onPress={() => input.current?.focus()} accessibilityLabel={t('6-digit OTP')} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {Array.from({ length: 6 }, (_, i) => {
          const on = !busy && i === Math.min(code.length, 5) && code.length < 6;
          return (
            <View key={i} style={{ width: 48, height: 56, borderRadius: 10, backgroundColor: on ? c.bg : c.s2, borderWidth: 1, borderColor: error ? c.hot : on ? c.t1 : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              <Txt size={22} lh={28} w={600}>{code[i] ?? ''}</Txt>
            </View>
          );
        })}
        <TextInput
          ref={input}
          value={code}
          onChangeText={(t) => { const d = t.replace(/\D/g, '').slice(0, 6); setCode(d); setError(null); if (d.length === 6) void verify(d); }}
          keyboardType="number-pad" inputMode="numeric" textContentType="oneTimeCode" autoComplete="sms-otp" maxLength={6} autoFocus
          accessibilityLabel={t('Enter the 6-digit code')}
          style={{ position: 'absolute', opacity: 0, width: '100%', height: 56, color: 'transparent', fontFamily: weight(400) }}
          caretHidden
        />
      </Pressable>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: -8 }}>
        <Txt color="t2">{t('Didn\'t get it?')}</Txt>
        {left > 0 ? (
          <Txt color="t3">{t('Resend in')} <Txt w={600} num>00:{String(left).padStart(2, '0')}</Txt></Txt>
        ) : resending ? <Txt color="t3">{t('Sending…')}</Txt> : (
          sms ? (
            <Txt color="t3">
              <Txt w={500} style={{ textDecorationLine: 'underline' }} onPress={() => void resend('sms')} accessibilityRole="button">{t('Resend SMS')}</Txt>
              {'  ·  '}
              <Txt w={500} style={{ textDecorationLine: 'underline' }} onPress={() => void resend('whatsapp')} accessibilityRole="button">WhatsApp</Txt>
            </Txt>
          ) : <Txt w={500} style={{ textDecorationLine: 'underline' }} onPress={() => void resend('whatsapp')} accessibilityRole="button">{t('Send again')}</Txt>
        )}
      </View>

      {dev ? <Notice tone="orange" text={t('Test server: the code is {code}', { code: dev })} /> : null}
      {error ? <Notice tone="red" icon="alert" text={error} /> : null}

      <Button large primary title={t('Verify & continue')} loading={busy} disabled={code.length !== 6} onPress={() => void verify(code)} />

      <View style={{ marginTop: 'auto', flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 14, paddingHorizontal: 16, borderWidth: 1, borderColor: c.bd, borderRadius: 12 }}>
        <Icon name="shield" size={18} color={c.t2} />
        <Txt size={13} lh={19} color="t2" style={{ flex: 1 }}>{t('{company} never asks for your OTP on a call. Don\'t share it with anyone.', { company })}</Txt>
      </View>
    </Page>
  );
}
