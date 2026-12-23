/** Customer app · Open an account: the request goes to the ERP's New Customer Requests; our team calls back. */
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError, post } from '@/lib/api';
import { COMPANY_NAME, PORTAL_COMPANY_ID } from '@/lib/config';
import { Icon } from '@/ui/Icon';
import { Button, Field, Input, Segments, Txt } from '@/ui/kit';
import { BackHeader, Footer, Notice, Page } from '@/ui/layout';

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN = /^[A-Z]{5}\d{4}[A-Z]$/;
type Kind = 'Weaver' | 'Trader' | 'Knitter' | 'Other';

export default function Kyc() {
  const [f, setF] = useState({ firmName: '', contactPerson: '', mobile: '', email: '', gstin: '', pan: '', address1: '', city: '', state: 'Gujarat', pincode: '', monthlyKg: '', referredBy: '' });
  const [kind, setKind] = useState<Kind>('Weaver');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [k]: v }));

  const mob = f.mobile.replace(/\D/g, '');
  const errs: Partial<Record<keyof typeof f, string>> = {
    firmName: f.firmName.trim().length < 2 ? 'Enter the firm name' : undefined,
    contactPerson: f.contactPerson.trim().length < 2 ? 'Enter your name' : undefined,
    mobile: !/^[6-9]\d{9}$/.test(mob) ? 'Enter a 10-digit mobile number' : undefined,
    gstin: f.gstin && !GSTIN.test(f.gstin.toUpperCase()) ? 'Enter a valid 15-character GSTIN' : undefined,
    pan: f.pan && !PAN.test(f.pan.toUpperCase()) ? 'Enter a valid PAN' : undefined,
    email: f.email && !/^\S+@\S+\.\S+$/.test(f.email) ? 'Enter a valid email' : undefined,
    city: f.city.trim().length < 2 ? 'Enter the city' : undefined,
    pincode: f.pincode && !/^\d{6}$/.test(f.pincode) ? 'Enter a 6-digit pincode' : undefined
  };
  const ok = Object.values(errs).every((e) => !e);
  const show = (k: keyof typeof f) => (touched ? errs[k] : undefined);

  const submit = async () => {
    setTouched(true);
    if (!ok) return;
    setBusy(true); setError(null);
    try {
      await post('/portal/kyc', {
        companyId: PORTAL_COMPANY_ID ?? undefined,
        firmName: f.firmName.trim(), contactPerson: f.contactPerson.trim(), mobile: mob, email: f.email.trim() || null,
        gstin: f.gstin.trim().toUpperCase() || null, pan: f.pan.trim().toUpperCase() || null, address1: f.address1.trim() || null,
        city: f.city.trim(), state: f.state.trim() || null, pincode: f.pincode.trim() || null, businessType: kind,
        monthlyKg: f.monthlyKg ? Number(f.monthlyKg.replace(/\D/g, '')) : null, referredBy: f.referredBy.trim() || null
      });
      setDone(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send your request. Please try again.');
    } finally { setBusy(false); }
  };

  if (done) {
    return (
      <Page header={<BackHeader title="Open an account" />} pad={24} gap={16} style={{ paddingTop: 48, alignItems: 'center' }}>
        <Icon name="check" size={40} stroke={2.25} />
        <Txt size={22} w={600} center>Request sent</Txt>
        <Txt size={15} lh={22} color="t2" center style={{ maxWidth: 300 }}>
          Thank you, {f.contactPerson.trim()}. Our team will call you on +91 {mob.slice(0, 5)} {mob.slice(5)} to open your account. You can log in once it is open.
        </Txt>
        <Button large primary title="Back to log in" onPress={() => router.replace('/customer/login')} style={{ alignSelf: 'stretch', marginTop: 12 }} />
      </Page>
    );
  }

  return (
    <Page
      header={<BackHeader title="Open an account" subtitle={COMPANY_NAME} />}
      footer={<Footer><Button large primary title="Send request" loading={busy} onPress={submit} /></Footer>}
      gap={16}>
      <Txt size={15} lh={22} color="t2">Tell us about your firm. We&apos;ll check the details and call you to open your account.</Txt>

      <Field label="Firm name" error={show('firmName')}><Input value={f.firmName} onChangeText={set('firmName')} autoCapitalize="words" placeholder="Patel Textiles" invalid={!!show('firmName')} /></Field>
      <Field label="Your name" error={show('contactPerson')}><Input value={f.contactPerson} onChangeText={set('contactPerson')} autoCapitalize="words" textContentType="name" invalid={!!show('contactPerson')} /></Field>
      <Field label="Mobile number" error={show('mobile')}>
        <Input value={f.mobile} onChangeText={(t) => set('mobile')(t.replace(/\D/g, '').slice(0, 10))} keyboardType="number-pad" inputMode="numeric" textContentType="telephoneNumber" placeholder="10 digits" invalid={!!show('mobile')} />
      </Field>
      <Field label="Business">
        <Segments<Kind> value={kind} onChange={setKind} options={[{ value: 'Weaver', label: 'Weaver' }, { value: 'Trader', label: 'Trader' }, { value: 'Knitter', label: 'Knitter' }, { value: 'Other', label: 'Other' }]} />
      </Field>
      <Field label="GSTIN" hint="Optional, but needed for GST bills" error={show('gstin')}>
        <Input value={f.gstin} onChangeText={(t) => set('gstin')(t.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 15))} autoCapitalize="characters" autoCorrect={false} placeholder="24AAPFP4821L1Z5" invalid={!!show('gstin')} />
      </Field>
      <Field label="PAN" hint="Optional" error={show('pan')}>
        <Input value={f.pan} onChangeText={(t) => set('pan')(t.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 10))} autoCapitalize="characters" autoCorrect={false} invalid={!!show('pan')} />
      </Field>
      <Field label="Address"><Input value={f.address1} onChangeText={set('address1')} multiline style={{ height: 80, paddingTop: 12, textAlignVertical: 'top' }} textContentType="fullStreetAddress" /></Field>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="City" error={show('city')}><Input value={f.city} onChangeText={set('city')} autoCapitalize="words" placeholder="Surat" invalid={!!show('city')} /></Field></View>
        <View style={{ flex: 1 }}><Field label="Pincode" error={show('pincode')}><Input value={f.pincode} onChangeText={(t) => set('pincode')(t.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" inputMode="numeric" invalid={!!show('pincode')} /></Field></View>
      </View>
      <Field label="State"><Input value={f.state} onChangeText={set('state')} autoCapitalize="words" /></Field>
      <Field label="Email" hint="Optional" error={show('email')}><Input value={f.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" textContentType="emailAddress" invalid={!!show('email')} /></Field>
      <Field label="Yarn you buy in a month (kg)" hint="Optional"><Input value={f.monthlyKg} onChangeText={(t) => set('monthlyKg')(t.replace(/\D/g, '').slice(0, 8))} keyboardType="number-pad" inputMode="numeric" placeholder="5000" /></Field>
      <Field label="Referred by" hint="Optional: a broker or a customer of ours"><Input value={f.referredBy} onChangeText={set('referredBy')} autoCapitalize="words" /></Field>

      {touched && !ok ? <Notice tone="red" icon="alert" text="Please fix the fields marked in red." /> : null}
      {error ? <Notice tone="red" icon="alert" text={error} /> : null}
    </Page>
  );
}
