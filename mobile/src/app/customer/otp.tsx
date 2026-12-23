/** Customer app · Enter the 6-digit code (sent by SMS or on WhatsApp) */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, TextInput, View, type TextInputInstance } from 'react-native';
import { ApiError, post } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { PortalAccount } from '@/lib/types';
import { useTheme, weight } from '@/theme';
import { Button, Txt } from '@/ui/kit';
import { BackHeader, Notice, Page } from '@/ui/layout';
import type { OtpSent } from './login';

const WAIT = 30;

export default function Otp() {
  const { c } = useTheme();
  const p = useLocalSearchParams<{ mobile: string; to: string; channel?: string; dev?: string }>();
  const { signInCustomer } = useSession();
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
      const r = await post<{ token: string; mobile: string; accounts: PortalAccount[] }>('/portal/verify', { mobile: p.mobile, code: value });
      await signInCustomer(r.token, r.mobile, r.accounts);
      router.replace(r.accounts.length > 1 ? '/customer/firm' : '/customer/home');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not check the code. Please try again.');
      setCode('');
      input.current?.focus();
    } finally { setBusy(false); }
  };

  const resend = async (channel: 'sms' | 'whatsapp') => {
    setResending(channel); setError(null);
    try {
      const r = await post<OtpSent>('/portal/otp', { mobile: p.mobile, channel });
      setTo(r.maskedTo); setChannel(r.channel); setDev(r.devCode ?? ''); setLeft(WAIT); setCode('');
      input.current?.focus();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send a new code.');
    } finally { setResending(false); }
  };

  return (
    <Page header={<BackHeader title="" />} pad={24} gap={24} style={{ paddingTop: 24 }}>
      <View style={{ gap: 8 }}>
        <Txt size={28} lh={34} w={600} style={{ letterSpacing: -0.56 }} accessibilityRole="header">Enter OTP</Txt>
        <Txt size={15} lh={22} color="t2">We sent a 6-digit code {channel === 'sms' ? 'by SMS' : 'on WhatsApp'} to {to}. It is valid for 10 minutes.</Txt>
        <Pressable onPress={() => router.back()} hitSlop={8} accessibilityRole="link">
          <Txt size={14} w={500} style={{ textDecorationLine: 'underline' }}>Change number</Txt>
        </Pressable>
      </View>

      <Pressable onPress={() => input.current?.focus()} accessibilityLabel="One-time code" style={{ flexDirection: 'row', gap: 8 }}>
        {Array.from({ length: 6 }, (_, i) => {
          const active = i === Math.min(code.length, 5);
          return (
            <View key={i} style={{ flex: 1, height: 56, borderRadius: 10, backgroundColor: c.s2, borderWidth: 1, borderColor: error ? c.hot : active ? c.t1 : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              <Txt size={22} w={600}>{code[i] ?? ''}</Txt>
            </View>
          );
        })}
        <TextInput
          ref={input}
          value={code}
          onChangeText={(t) => { const d = t.replace(/\D/g, '').slice(0, 6); setCode(d); setError(null); if (d.length === 6) void verify(d); }}
          keyboardType="number-pad" inputMode="numeric" textContentType="oneTimeCode" autoComplete="sms-otp" maxLength={6} autoFocus
          accessibilityLabel="Enter the 6-digit code"
          style={{ position: 'absolute', opacity: 0, width: '100%', height: 56, color: 'transparent', fontFamily: weight(400) }}
          caretHidden
        />
      </Pressable>

      {dev ? <Notice tone="orange" text={`Test server: the code is ${dev}`} /> : null}
      {error ? <Notice tone="red" icon="alert" text={error} /> : null}

      <Button primary title="Verify and continue" loading={busy} disabled={code.length !== 6} onPress={() => void verify(code)} />

      <View style={{ alignItems: 'center', gap: 12 }}>
        {left > 0 ? (
          <Txt size={14} color="t3">Didn&apos;t get it? Send again in 0:{String(left).padStart(2, '0')}</Txt>
        ) : (
          <View style={{ flexDirection: 'row', gap: 10, alignSelf: 'stretch' }}>
            <Button small flex title="Send by SMS" loading={resending === 'sms'} disabled={!!resending} onPress={() => void resend('sms')} />
            <Button small flex title="On WhatsApp" icon="whatsapp" loading={resending === 'whatsapp'} disabled={!!resending} onPress={() => void resend('whatsapp')} />
          </View>
        )}
      </View>
    </Page>
  );
}
