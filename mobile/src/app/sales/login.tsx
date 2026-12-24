/** Sales app · Sign in with the ERP user (same email and password as the ERP) */
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View, type TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, post } from '@/lib/api';
import { COMPANY_NAME } from '@/lib/config';
import { useSession } from '@/lib/session';
import type { StaffUser } from '@/lib/types';
import { Button, Field, Input, Logo, Txt } from '@/ui/kit';
import { Notice, Page } from '@/ui/layout';
import { t } from '@/lib/i18n';
import { LangSwitch } from '@/ui/LangSwitch';

export default function SalesLogin() {
  const ins = useSafeAreaInsets();
  const { signInSales } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pw = useRef<TextInputInstance>(null);
  const ok = /^\S+@\S+\.\S+$/.test(email.trim()) && password.length > 0;

  const submit = async () => {
    if (!ok) return;
    setBusy(true); setError(null);
    try {
      const r = await post<{ token: string; user: StaffUser }>('/sales-app/login', { email: email.trim().toLowerCase(), password });
      if (!r.user.companies.length) { setError(t('Your user has no company. Ask the admin to give you access in the ERP (Users).')); return; }
      await signInSales(r.token, r.user);
      router.replace(r.user.companies.length === 1 ? '/sales/home' : '/sales/company');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('Could not sign in. Please try again.'));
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
        <Txt size={15} lh={22} color="t2">{t('Use your YarnFlow ERP email and password.')}</Txt>
      </View>
      <View style={{ gap: 16 }}>
        <Field label={t('Email')}>
          <Input value={email} onChangeText={(t) => { setEmail(t); setError(null); }} keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
            textContentType="username" autoComplete="email" returnKeyType="next" onSubmitEditing={() => pw.current?.focus()} placeholder={t('you@shreeumiyayarn.com')} />
        </Field>
        <Field label={t('Password')}>
          <Input ref={pw} value={password} onChangeText={(t) => { setPassword(t); setError(null); }} secureTextEntry textContentType="password" autoComplete="current-password"
            returnKeyType="go" onSubmitEditing={submit} />
        </Field>
      </View>
      {error ? <Notice tone="red" icon="alert" text={error} /> : null}
      <Button large primary title={t('Sign in')} loading={busy} disabled={!ok} onPress={submit} />
      <Txt size={12} lh={17} color="t3" center style={{ marginTop: 'auto' }}>{t('Forgot your password? Ask the ERP admin to reset it in Users.')}</Txt>
    </Page>
  );
}
