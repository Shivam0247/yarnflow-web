/**
 * Customer app · Open an account (design: Kyc — five sections, documents, Save draft / Submit KYC).
 * The request lands in the ERP's New Customer Requests with every detail and document; the office verifies it,
 * opens the party and sets the credit limit, credit days, sales and collection person.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, TextInput, View, type KeyboardTypeOptions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, get, post, qs } from '@/lib/api';
import { COMPANY_NAME, PORTAL_COMPANY_ID } from '@/lib/config';
import { getJson, setJson } from '@/lib/storage';
import { KINDS, PickError, pickDocument, type Kind, type Picked, type Source } from '@/lib/upload';
import { useSide } from '@/ui/frame';
import { useTheme, weight } from '@/theme';
import { UploadTile } from '@/ui/cust';
import { Bar, IB, Sel } from '@/ui/d';
import { Icon } from '@/ui/Icon';
import { Button, Txt } from '@/ui/kit';
import { Notice, Page } from '@/ui/layout';
import { t } from '@/lib/i18n';

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN = /^[A-Z]{5}\d{4}[A-Z]$/;
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const MOB = /^[6-9]\d{9}$/;
const DRAFT = 'yf.customer.kycDraft';
const LOOMS = ['Water jet', 'Air jet', 'Rapier', 'Power loom', 'Knitting', 'Other'];
const SAMAJ = ['Kadva Patidar', 'Leuva Patidar', 'Other'];

type Cheque = { no: string; bank: string; firm: string };
type Form = {
  gstin: string; firmName: string; pan: string; looms: string; loomType: string;
  address: string; city: string; pincode: string; contactPerson: string; mobile: string; otherMobile: string;
  gaam: string; sakh: string; samaj: string; residence: string; reference: string; broker: string;
  bank: string; accountNo: string; ifsc: string; cheques: Cheque[]; aadhaar: string; agree: boolean;
};
const EMPTY: Form = { gstin: '', firmName: '', pan: '', looms: '', loomType: 'Water jet', address: '', city: 'Surat', pincode: '', contactPerson: '', mobile: '', otherMobile: '',
  gaam: '', sakh: '', samaj: 'Kadva Patidar', residence: '', reference: '', broker: '', bank: '', accountNo: '', ifsc: '', cheques: [{ no: '', bank: '', firm: '' }], aadhaar: '', agree: false };
const digits = (s: string) => s.replace(/\D/g, '');
const mob10 = (s: string) => digits(s).slice(-10);

function Card({ n, title, done, right, children }: { n: number; title: string; done: boolean; right?: ReactNode; children: ReactNode }) {
  const { c, dark } = useTheme();
  return (
    <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, padding: 16, gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 24, height: 24, borderRadius: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? 'rgba(34,197,94,0.15)' : c.s2 }}>
          <Txt size={12} lh={16} w={600} style={{ color: done ? (dark ? '#4ADE80' : '#15803D') : c.t2 }}>{String(n)}</Txt>
        </View>
        <Txt size={15} w={600} style={{ flex: 1 }}>{t(title)}</Txt>
        {right}
      </View>
      {children}
    </View>
  );
}
function Fld({ label, req, hint, error, children, flex = 1 }: { label: string; req?: boolean; hint?: ReactNode; error?: string | null; children: ReactNode; flex?: number }) {
  const { dark } = useTheme();
  const red = dark ? '#F87171' : '#B91C1C';
  return (
    <View style={{ gap: 6, flex, minWidth: 0 }}>
      <Txt size={13} color="t3">{t(label)}{req ? <Txt size={13} w={500} style={{ color: red }}> *</Txt> : null}</Txt>
      {children}
      {error ? <Txt size={12} style={{ color: red }}>{t(error)}</Txt> : hint ? (typeof hint === 'string' ? <Txt size={12} color="t3">{t(hint)}</Txt> : hint) : null}
    </View>
  );
}
function Inp({ value, onChange, bad, kb, ph, caps, max, onBlur, raised, label }: { value: string; onChange: (v: string) => void; bad?: boolean; kb?: KeyboardTypeOptions; ph?: string;
  caps?: 'characters' | 'words' | 'none'; max?: number; onBlur?: () => void; raised?: boolean; label: string }) {
  const { c } = useTheme();
  return (
    <TextInput value={value} onChangeText={onChange} onBlur={onBlur} keyboardType={kb} placeholder={ph ? t(ph) : undefined} placeholderTextColor={c.t3} autoCapitalize={caps ?? 'words'} maxLength={max} accessibilityLabel={t(label)}
      style={{ height: 44, borderRadius: 10, borderWidth: 1, borderColor: bad ? c.hot : 'transparent', backgroundColor: raised ? c.bg : c.s2, paddingHorizontal: 12, fontSize: 15, color: c.t1, fontFamily: weight(400), minWidth: 0, outlineStyle: 'none' } as object} />
  );
}
const Row = ({ children }: { children: ReactNode }) => <View style={{ flexDirection: 'row', gap: 10 }}>{children}</View>;

export default function Kyc() {
  const ins = useSafeAreaInsets();
  const side20 = useSide(20);
  const { c, dark } = useTheme();
  const p = useLocalSearchParams<{ mobile?: string }>();
  const [f, setF] = useState<Form>({ ...EMPTY, mobile: p.mobile ? mob10(p.mobile) : '' });
  const [files, setFiles] = useState<Partial<Record<Kind, Picked>>>({});
  const [brokers, setBrokers] = useState<{ id: number; name: string }[]>([]);
  const [gst, setGst] = useState<{ state: 'idle' | 'checking' | 'ok' | 'fail'; text?: string }>({ state: 'idle' });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'red' | 'green'; text: string } | null>(null);
  const [done, setDone] = useState<{ uploaded: number; failed: string[] } | null>(null);
  const ok = dark ? '#4ADE80' : '#15803D';

  useEffect(() => {
    let alive = true;
    getJson<Form>(DRAFT).then((d) => { if (alive && d) setF((cur) => ({ ...EMPTY, ...d, mobile: d.mobile || cur.mobile })); });
    get<{ id: number; name: string }[]>(`/portal/brokers${qs({ companyId: PORTAL_COMPANY_ID ?? undefined })}`).then((b) => { if (alive) setBrokers(b); }, () => undefined);
    return () => { alive = false; };
  }, []);
  const set = <K extends keyof Form>(k: K) => (v: Form[K]) => setF((s) => ({ ...s, [k]: v }));

  // GSTIN: checked with the GST portal when complete; the firm name, PAN and address are filled from it
  const verifyGst = async (g: string) => {
    if (!GSTIN.test(g)) return;
    setGst({ state: 'checking' });
    try {
      const d = await post<{ legalName: string | null; tradeName: string | null; address: string | null; city: string | null; pincode: string | null; pan: string }>('/portal/gstin', { gstin: g, companyId: PORTAL_COMPANY_ID ?? undefined });
      setF((s) => ({ ...s, firmName: s.firmName || d.tradeName || d.legalName || '', pan: d.pan, address: s.address || d.address || '', city: d.city || s.city, pincode: s.pincode || d.pincode || '' }));
      setGst({ state: 'ok', text: t('Verified · firm name and address filled from GST') });
    } catch (e) {
      setF((s) => ({ ...s, pan: s.pan || g.slice(2, 12) }));
      setGst({ state: 'fail', text: e instanceof ApiError && /not active|valid GSTIN/i.test(e.message) ? e.message : t('Could not check with the GST portal right now · please fill the details') });
    }
  };

  const e = {
    gstin: !GSTIN.test(f.gstin) ? 'Enter the 15-character GSTIN' : null,
    firmName: f.firmName.trim().length < 2 ? 'Enter the firm name' : null,
    pan: !PAN.test(f.pan) ? 'Enter a valid PAN' : f.gstin.length === 15 && f.gstin.slice(2, 12) !== f.pan ? 'PAN does not match the GSTIN' : null,
    looms: !(Number(f.looms) > 0) ? 'Enter the number of looms' : null,
    address: f.address.trim().length < 5 ? 'Enter the factory address' : null,
    city: f.city.trim().length < 2 ? 'Enter the city' : null,
    pincode: !/^\d{6}$/.test(f.pincode) ? 'Enter the 6-digit pincode' : null,
    contactPerson: f.contactPerson.trim().length < 2 ? 'Enter the contact person' : null,
    mobile: !MOB.test(mob10(f.mobile)) ? 'Enter a 10-digit mobile number' : null,
    otherMobile: f.otherMobile && !MOB.test(mob10(f.otherMobile)) ? 'Enter a 10-digit mobile number' : null,
    gaam: f.gaam.trim().length < 2 ? 'Enter your gaam' : null,
    residence: f.residence.trim().length < 5 ? 'Enter your Surat residence' : null,
    reference: f.reference.trim().length < 3 ? 'Enter a reference with name and mobile' : null,
    bank: f.bank.trim().length < 2 ? 'Enter the bank' : null,
    accountNo: !/^\d{9,18}$/.test(digits(f.accountNo)) ? 'Enter the account number' : null,
    ifsc: !IFSC.test(f.ifsc) ? 'Enter a valid IFSC' : null,
    aadhaar: !/^\d{12}$/.test(digits(f.aadhaar)) ? 'Enter the 12-digit Aadhaar number' : null
  };
  const secs = [
    !e.gstin && !e.firmName && !e.pan && !e.looms,
    !e.address && !e.city && !e.pincode && !e.contactPerson && !e.mobile && !e.otherMobile,
    !e.gaam && !e.residence && !e.reference,
    !e.bank && !e.accountNo && !e.ifsc && !e.aadhaar,
    KINDS.filter((k) => k.required).every((k) => files[k.key])
  ];
  const nDocs = KINDS.filter((k) => files[k.key]).length;
  const show = (k: keyof typeof e) => (touched ? e[k] : null);

  const pick = async (kind: Kind, src: Source) => {
    setMsg(null);
    try { const x = await pickDocument(src, kind); if (x) setFiles((s) => ({ ...s, [kind]: x })); }
    catch (err) { setMsg({ tone: 'red', text: err instanceof PickError ? t(err.message) : t('Could not add this file.') }); }
  };
  const saveDraft = async () => {
    await setJson(DRAFT, { ...f, agree: false });
    setMsg({ tone: 'green', text: t('Draft saved on this phone. Documents are added again when you submit.') });
  };
  const submit = async () => {
    setTouched(true); setMsg(null);
    if (!secs.slice(0, 4).every(Boolean)) { setMsg({ tone: 'red', text: t('Please fill the fields marked in red.') }); return; }
    if (!secs[4]) { setMsg({ tone: 'red', text: t('Please add the GST certificate, Aadhaar (both sides), PAN card and a cancelled cheque.') }); return; }
    if (!f.agree) { setMsg({ tone: 'red', text: t('Please confirm the details are correct.') }); return; }
    setBusy(true);
    try {
      const r = await post<{ id: number; uploadKey: string }>('/portal/kyc', {
        companyId: PORTAL_COMPANY_ID ?? undefined, firmName: f.firmName.trim(), gstin: f.gstin, pan: f.pan, contactPerson: f.contactPerson.trim(), mobile: mob10(f.mobile),
        address1: f.address.trim(), city: f.city.trim(), state: 'Gujarat', pincode: f.pincode, businessType: f.loomType, referredBy: f.reference.trim(),
        details: {
          looms: Number(f.looms), loomType: f.loomType, otherMobile: f.otherMobile ? mob10(f.otherMobile) : null, gaam: f.gaam.trim(), sakh: f.sakh.trim() || null, samaj: f.samaj,
          residence: f.residence.trim(), reference: f.reference.trim(), broker: f.broker || null, bank: f.bank.trim(), accountNo: digits(f.accountNo), ifsc: f.ifsc,
          aadhaar: digits(f.aadhaar), gstVerified: gst.state === 'ok',
          cheques: f.cheques.filter((q) => q.no.trim()).map((q) => ({ no: q.no.trim(), bank: q.bank.trim(), firm: q.firm.trim() }))
        }
      });
      const failed: string[] = [];
      let uploaded = 0;
      for (const k of KINDS) {
        const x = files[k.key];
        if (!x) continue;
        try { await post(`/portal/kyc/${r.id}/files`, { key: r.uploadKey, kind: k.key, fileName: x.fileName, contentType: x.contentType, data: x.data }); uploaded++; }
        catch { failed.push(k.label); }
      }
      await setJson(DRAFT, null);
      setDone({ uploaded, failed });
    } catch (err) {
      setMsg({ tone: 'red', text: err instanceof ApiError ? err.message : t('Could not send your KYC. Please try again.') });
    } finally { setBusy(false); }
  };

  if (done) {
    return (
      <Page header={<View />} pad={20} gap={24} style={{ paddingTop: Math.max(80, ins.top + 36), paddingBottom: Math.max(32, ins.bottom + 16), flexGrow: 1 }}>
        <View style={{ alignItems: 'center', gap: 14 }}>
          <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: 'rgba(34,197,94,0.15)', alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={34} color={ok} stroke={2.5} /></View>
          <Txt size={26} lh={32} w={600} center>{t('KYC sent')}</Txt>
          <Txt size={15} lh={22} color="t2" center style={{ maxWidth: 310 }}>{t('{company} will verify your details and call you on {mobile}. You can log in once your account is opened.', { company: COMPANY_NAME, mobile: `+91 ${mob10(f.mobile).replace(/(\d{5})(\d{5})/, '$1 $2')}` })}</Txt>
        </View>
        {done.failed.length ? <Notice tone="orange" icon="alert" text={t('{docs} could not be uploaded. Our team will collect them when they call.', { docs: done.failed.map((x) => t(x)).join(', ') })} /> : null}
        <View style={{ marginTop: 'auto' }}><Button large primary title={t('Back to log in')} onPress={() => router.replace('/customer/login')} /></View>
      </Page>
    );
  }

  const hint = gst.state === 'checking' ? t('Checking with the GST portal…')
    : gst.state === 'ok' ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name="check" size={14} color={ok} /><Txt size={12} color="t3">{gst.text}</Txt></View>
    : gst.text ?? t('Firm name and address fill from GST');

  return (
    <Page
      header={
        <View style={{ paddingTop: Math.max(ins.top, 36) + 8, paddingHorizontal: side20, paddingBottom: 14, gap: 14, borderBottomWidth: 1, borderBottomColor: c.bd, backgroundColor: c.bg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <IB icon="left" label={t('Back')} onPress={() => router.back()} />
            <View style={{ flex: 1 }}><Txt size={17} w={600}>{t('Open an account')}</Txt><Txt size={13} color="t3">{t('KYC · takes about 5 minutes')}</Txt></View>
          </View>
          <View style={{ flexDirection: 'row', gap: 4 }} accessibilityRole="progressbar" accessibilityLabel={t('{n} of 5 sections done', { n: secs.filter(Boolean).length })}>
            {secs.map((d, i) => <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: d ? c.t1 : c.s3 }} />)}
          </View>
        </View>
      }
      footer={
        <Bar gap={10}>
          <Button large title={t('Save draft')} onPress={() => void saveDraft()} disabled={busy} style={{ flex: 1 }} />
          <Button large primary title={t('Submit KYC')} loading={busy} onPress={() => void submit()} style={{ flex: 2 }} />
        </Bar>
      }
      gap={12}>
      <Card n={1} title="Firm details" done={secs[0]}>
        <Fld label="GSTIN" req hint={hint} error={show('gstin')}>
          <Inp label="GSTIN" value={f.gstin} caps="characters" max={15} bad={!!show('gstin')}
            onChange={(v) => { const g = v.toUpperCase().replace(/[^0-9A-Z]/g, ''); set('gstin')(g); setGst({ state: 'idle' }); if (g.length === 15) void verifyGst(g); }} />
        </Fld>
        <Fld label="Firm / party name" req error={show('firmName')}><Inp label="Firm / party name" value={f.firmName} onChange={set('firmName')} max={160} bad={!!show('firmName')} /></Fld>
        <Fld label="PAN" req error={show('pan')}><Inp label="PAN" value={f.pan} caps="characters" max={10} onChange={(v) => set('pan')(v.toUpperCase().replace(/[^0-9A-Z]/g, ''))} bad={!!show('pan')} /></Fld>
        <Row>
          <Fld label="Looms" req error={show('looms')}><Inp label="Looms" value={f.looms} kb="number-pad" max={5} onChange={(v) => set('looms')(digits(v))} bad={!!show('looms')} /></Fld>
          <Fld label="Loom type"><Sel title="Loom type" height={44} items={LOOMS.map((x) => ({ key: x, label: x }))} value={f.loomType} onChange={set('loomType')} /></Fld>
        </Row>
      </Card>

      <Card n={2} title="Address & contact" done={secs[1]}>
        <Fld label="Factory address" req error={show('address')}><Inp label="Factory address" value={f.address} onChange={set('address')} max={300} bad={!!show('address')} /></Fld>
        <Row>
          <Fld label="City" req error={show('city')}><Inp label="City" value={f.city} onChange={set('city')} max={80} bad={!!show('city')} /></Fld>
          <Fld label="Pincode" req error={show('pincode')}><Inp label="Pincode" value={f.pincode} kb="number-pad" max={6} onChange={(v) => set('pincode')(digits(v))} bad={!!show('pincode')} /></Fld>
        </Row>
        <Fld label="Contact person" req error={show('contactPerson')}><Inp label="Contact person" value={f.contactPerson} onChange={set('contactPerson')} max={120} bad={!!show('contactPerson')} /></Fld>
        <Row>
          <Fld label="Contact number" req flex={1.3} error={show('mobile')}><Inp label="Contact number" value={f.mobile} kb="phone-pad" max={14} onChange={set('mobile')} bad={!!show('mobile')} /></Fld>
          <Fld label="Other mobile" error={show('otherMobile')}><Inp label="Other mobile" value={f.otherMobile} kb="phone-pad" max={14} ph="Optional" onChange={set('otherMobile')} bad={!!show('otherMobile')} /></Fld>
        </Row>
      </Card>

      <Card n={3} title="Native details & reference" done={secs[2]}>
        <Row>
          <Fld label="Gaam" req error={show('gaam')}><Inp label="Gaam" value={f.gaam} onChange={set('gaam')} max={80} bad={!!show('gaam')} /></Fld>
          <Fld label="Sakh"><Inp label="Sakh" value={f.sakh} onChange={set('sakh')} max={80} /></Fld>
        </Row>
        <Fld label="Samaj" req><Sel title="Samaj" height={44} items={SAMAJ.map((x) => ({ key: x, label: x }))} value={f.samaj} onChange={set('samaj')} /></Fld>
        <Fld label="Surat residence" req error={show('residence')}><Inp label="Surat residence" value={f.residence} onChange={set('residence')} max={300} bad={!!show('residence')} /></Fld>
        <Fld label="Reference (name & mobile)" req error={show('reference')}><Inp label="Reference (name and mobile)" value={f.reference} onChange={set('reference')} max={120} bad={!!show('reference')} /></Fld>
        <Fld label="Broker">
          <Sel title="Broker" height={44} items={[...brokers.map((b) => ({ key: b.name, label: b.name })), { key: '', label: t('No broker') }]} value={f.broker} onChange={set('broker')} />
        </Fld>
      </Card>

      <Card n={4} title="Bank, cheques & Aadhaar" done={secs[3]}>
        <Fld label="Bank" req error={show('bank')}><Inp label="Bank" value={f.bank} onChange={set('bank')} max={120} ph="Bank · branch" bad={!!show('bank')} /></Fld>
        <Row>
          <Fld label="Account no." req flex={1.3} error={show('accountNo')}><Inp label="Account number" value={f.accountNo} kb="number-pad" max={22} onChange={(v) => set('accountNo')(digits(v).replace(/(\d{4})(?=\d)/g, '$1 '))} bad={!!show('accountNo')} /></Fld>
          <Fld label="IFSC" req error={show('ifsc')}><Inp label="IFSC" value={f.ifsc} caps="characters" max={11} onChange={(v) => set('ifsc')(v.toUpperCase().replace(/[^0-9A-Z]/g, ''))} bad={!!show('ifsc')} /></Fld>
        </Row>
        {f.cheques.map((q, i) => {
          const filled = !!(q.no.trim() && q.bank.trim());
          const upd = (k: keyof Cheque) => (v: string) => setF((s) => ({ ...s, cheques: s.cheques.map((x, j) => (j === i ? { ...x, [k]: k === 'no' ? digits(v).slice(0, 6) : v } : x)) }));
          return (
            <View key={i} style={{ borderRadius: 10, backgroundColor: c.s1, padding: 12, gap: 10 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Txt w={500}>{t('Security cheque {n}', { n: i + 1 })}</Txt>
                {filled ? <Txt size={12} w={500} style={{ color: ok }}>{t('Added')}</Txt> : i > 0 ? (
                  <Pressable hitSlop={8} onPress={() => setF((s) => ({ ...s, cheques: s.cheques.filter((_, j) => j !== i) }))}><Txt size={12} w={500} color="t3">{t('Remove')}</Txt></Pressable>
                ) : <Txt size={12} color="t3">{t('Optional')}</Txt>}
              </View>
              <Row>
                <Fld label="Cheque no."><Inp label={t('Cheque {n} number', { n: i + 1 })} value={q.no} kb="number-pad" raised onChange={upd('no')} /></Fld>
                <Fld label="Bank"><Inp label={t('Cheque {n} bank', { n: i + 1 })} value={q.bank} raised onChange={upd('bank')} max={60} /></Fld>
                <Fld label="Firm"><Inp label={t('Cheque {n} firm', { n: i + 1 })} value={q.firm} raised onChange={upd('firm')} max={60} /></Fld>
              </Row>
            </View>
          );
        })}
        {f.cheques.length < 2 ? <Button title={t('Add security cheque 2')} onPress={() => setF((s) => ({ ...s, cheques: [...s.cheques, { no: '', bank: '', firm: '' }] }))} style={{ height: 44 }} /> : null}
        <Fld label="Aadhaar card no." req error={show('aadhaar')} hint="Shown masked · used only for KYC">
          <Inp label="Aadhaar card number" value={f.aadhaar} kb="number-pad" max={14} onChange={(v) => set('aadhaar')(digits(v).slice(0, 12).replace(/(\d{4})(?=\d)/g, '$1 '))} bad={!!show('aadhaar')} />
        </Fld>
      </Card>

      <Card n={5} title="Documents" done={secs[4]} right={<Txt size={13} color="t3">{t('{a} of {b}', { a: nDocs, b: KINDS.length })}</Txt>}>
        <View style={{ gap: 10 }}>
          {[0, 2, 4].map((i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
              {KINDS.slice(i, i + 2).map((k) => <UploadTile key={k.key} label={k.label} hint={k.hint} fileName={files[k.key]?.fileName ?? null} onPick={(s) => void pick(k.key, s)} />)}
            </View>
          ))}
        </View>
      </Card>

      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: f.agree }} onPress={() => set('agree')(!f.agree)} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 4, paddingHorizontal: 2 }}>
        <View style={{ width: 18, height: 18, borderRadius: 4, marginTop: 1, borderWidth: 1.5, borderColor: f.agree ? c.ib : c.bd2, backgroundColor: f.agree ? c.ib : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
          {f.agree ? <Icon name="check" size={12} color={c.it} stroke={3} /> : null}
        </View>
        <Txt size={13} lh={19} color="t2" style={{ flex: 1 }}>{t('I confirm these details are correct and allow {company} to verify them.', { company: COMPANY_NAME })}</Txt>
      </Pressable>
      <View style={{ flexDirection: 'row', gap: 10, padding: 14, borderRadius: 12, backgroundColor: c.s1 }}>
        <Icon name="info" size={18} color={c.t2} />
        <Txt size={13} lh={19} color="t2" style={{ flex: 1 }}>{t('Credit limit, credit days, sales person and collection person are set by {company} after verification.', { company: COMPANY_NAME })}</Txt>
      </View>
      {msg ? <Notice tone={msg.tone} icon={msg.tone === 'red' ? 'alert' : 'check'} text={msg.text} /> : null}
    </Page>
  );
}
