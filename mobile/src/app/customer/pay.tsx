/**
 * Customer app · Pay (design: Pay — RTGS / NEFT / IMPS or UPI).
 * Bank details come from the ERP's company master. Until the bank gives each customer a virtual account no.,
 * this shows the company's own current account and asks the customer to quote the bill numbers.
 */
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { qs } from '@/lib/api';
import { amt2 } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { useTheme } from '@/theme';
import { Bar, Hdr, IB, Seg } from '@/ui/d';
import { Icon } from '@/ui/Icon';
import { Button, Txt } from '@/ui/kit';
import { ErrorView, Loading, Page } from '@/ui/layout';
import { Qr } from '@/ui/Qr';

type Bill = { id: number; number: string; pending: number; overdueDays: number };
type Pay = { accountName: string; bankName: string | null; branch: string | null; accountNo: string | null; ifsc: string | null; upiId: string | null; bills: Bill[]; total: number; overdue: number; onAccount: number; net: number };
const UPI_MAX = 100000;
const inr0 = (n: number) => Math.round(n).toLocaleString('en-IN');

function Fr({ k, v, big, copy, last }: { k: string; v: string; big?: boolean; copy?: boolean; last?: boolean }) {
  const { c } = useTheme();
  const [done, setDone] = useState(false);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.bd }}>
      <View style={{ flex: 1 }}>
        <Txt size={12} color="t3">{k}</Txt>
        <Txt w={big ? 600 : 500} size={big ? 16 : 14} num style={big ? { letterSpacing: 0.32 } : undefined} selectable>{v}</Txt>
      </View>
      {copy && (
        <Pressable accessibilityRole="button" accessibilityLabel={`Copy ${k}`} onPress={() => { void Clipboard.setStringAsync(v); setDone(true); setTimeout(() => setDone(false), 1500); }}
          style={{ height: 30, paddingHorizontal: 10, borderRadius: 8, backgroundColor: c.s2, flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          {done && <Icon name="check" size={13} color={c.t1} />}
          <Txt size={12} w={500}>{done ? 'Copied' : 'Copy'}</Txt>
        </Pressable>
      )}
    </View>
  );
}
const Stp = ({ n, children }: { n: number; children: string }) => {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <View style={{ width: 22, height: 22, borderRadius: 6, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}><Txt size={12} lh={16} color="t2">{String(n)}</Txt></View>
      <Txt size={13} lh={18} style={{ flex: 1 }}>{children}</Txt>
    </View>
  );
};

export default function PayScreen() {
  const { c, dark } = useTheme();
  const { account } = useSession();
  const p = useLocalSearchParams<{ bills?: string }>();
  const [m, setM] = useState<'bank' | 'upi'>('bank');
  const { data, error, loading, reload } = useApi<Pay>(account ? `/portal/pay${qs({ accountId: account.id })}` : null);
  const ok = dark ? '#4ADE80' : '#15803D', warn = dark ? '#FB923C' : '#C2410C';

  const want = new Set((p.bills ?? '').split(',').map(Number).filter(Boolean));
  const all = data?.bills ?? [];
  // the bills being paid: those asked for, else the overdue ones, else all pending
  const bills = want.size ? all.filter((b) => want.has(b.id)) : all.some((b) => b.overdueDays > 0) ? all.filter((b) => b.overdueDays > 0) : all;
  // nothing bill-wise but a balance (an opening balance not against a bill): pay that
  const opening = !bills.length && !want.size && (data?.net ?? 0) > 0.5 ? data!.net : 0;
  const amount = Math.round((bills.reduce((s, b) => s + b.pending, 0) + opening) * 100) / 100;
  const names = bills.map((b) => b.number);
  const paying = opening ? 'Paying opening balance' : !names.length ? 'Nothing pending' : names.length <= 2 ? `Paying ${names.join(' + ')}` : `Paying ${names.length} bills`;

  // UPI: one payment up to ₹ 1 lakh — the biggest bills that fit go first, the rest by RTGS or another UPI payment
  const upiFirst: Bill[] = [];
  let upiAmt = 0;
  for (const b of [...bills].sort((a, b2) => b2.pending - a.pending)) if (upiAmt + b.pending <= UPI_MAX) { upiFirst.push(b); upiAmt += b.pending; }
  const rest = bills.filter((b) => !upiFirst.includes(b));
  const upiLink = data?.upiId && upiAmt > 0
    ? `upi://pay?${new URLSearchParams({ pa: data.upiId, pn: data.accountName, am: upiAmt.toFixed(2), cu: 'INR', tn: upiFirst.map((b) => b.number).join(' ').slice(0, 50) })}` : null;

  return (
    <Page
      header={
        <Hdr column>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <IB icon="left" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/customer/accounts'))} />
            <View style={{ flex: 1 }}>
              <Txt size={12} color="t3" numberOfLines={1}>{data ? paying : ' '}</Txt>
              <Txt size={20} lh={26} w={600} num>₹ {amt2(amount)}</Txt>
            </View>
          </View>
          <Seg value={m} onChange={setM} fill items={[{ key: 'bank', label: 'RTGS / NEFT / IMPS' }, { key: 'upi', label: 'UPI' }]} />
        </Hdr>
      }
      footer={
        <Bar gap={10}>
          <Button large title="Later" onPress={() => router.back()} style={{ flex: 1 }} />
          <Button large primary title="I've paid · check status" onPress={() => router.replace('/customer/accounts')} style={{ flex: 2 }} />
        </Bar>
      }
      gap={12}>
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : data ? (
        m === 'bank' ? (
          <>
            {data.accountNo ? (
              <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 6, paddingHorizontal: 16 }}>
                <Fr k="Account name" v={data.accountName} copy />
                <Fr k="Account no." v={data.accountNo} big copy />
                {data.ifsc ? <Fr k="IFSC" v={data.ifsc} copy /> : null}
                <Fr k="Bank" v={[data.bankName, data.branch].filter(Boolean).join(' · ') || '—'} last />
              </View>
            ) : (
              <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, padding: 16 }}><Txt color="t2">Bank details are not set up yet. Please call the office for payment details.</Txt></View>
            )}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Icon name="shieldCheck" size={16} color={ok} />
              <Txt size={13} lh={18} w={500} style={{ color: ok, flex: 1 }}>Write {names.length ? names.join(', ') : `${account?.name ?? 'your firm name'}`} in the payment remark, so it is matched to {names.length === 1 ? 'this bill' : names.length ? 'these bills' : 'your account'} quickly.</Txt>
            </View>
            <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, gap: 10 }}>
              <Txt w={600}>How to pay</Txt>
              <Stp n={1}>Add this account as beneficiary in your bank app (one time).</Stp>
              <Stp n={2}>Send by RTGS for ₹ 2 lakh and above, NEFT or IMPS below that.</Stp>
              <Stp n={3}>Once the office posts the receipt, it shows in your ledger and the bill is cleared.</Stp>
            </View>
          </>
        ) : !data.upiId ? (
          <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, padding: 16, gap: 6 }}>
            <Txt w={600}>UPI is not set up yet</Txt>
            <Txt size={13} color="t2">Please pay by RTGS / NEFT / IMPS for now.</Txt>
          </View>
        ) : (
          <>
            <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, gap: 10, alignItems: 'center' }}>
              {upiLink ? (
                <View style={{ borderRadius: 12, borderWidth: 1, borderColor: c.bd, overflow: 'hidden', padding: 6, backgroundColor: '#FFFFFF' }} accessibilityLabel={`UPI QR code for ₹ ${inr0(upiAmt)}`}>
                  <Qr value={upiLink} size={188} />
                </View>
              ) : null}
              <Txt w={600}>Scan with any UPI app</Txt>
              <Txt size={12} color="t3" center>Pay to {data.upiId}{upiFirst.length ? ` · ${upiFirst.map((b) => b.number).join(', ')}` : ''}</Txt>
              {upiLink ? <Button large primary title="Open UPI app" onPress={() => void Linking.openURL(upiLink)} style={{ alignSelf: 'stretch' }} /> : null}
            </View>
            {rest.length ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Icon name="alert" size={16} color={warn} />
                <Txt size={13} lh={18} w={500} style={{ color: warn, flex: 1 }}>
                  {upiFirst.length
                    ? `UPI allows up to ₹ ${inr0(UPI_MAX)} per payment. ₹ ${inr0(rest.reduce((s, b) => s + b.pending, 0))} (${rest.map((b) => b.number).join(', ')}) goes in a second UPI payment, or pay the full amount by RTGS.`
                    : `UPI allows up to ₹ ${inr0(UPI_MAX)} per payment, and ${rest.length === 1 ? 'this bill is' : 'each bill is'} above that. Please pay by RTGS / NEFT.`}
                </Txt>
              </View>
            ) : null}
          </>
        )
      ) : null}
    </Page>
  );
}
