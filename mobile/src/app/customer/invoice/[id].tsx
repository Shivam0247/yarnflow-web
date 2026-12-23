/** Customer app · Tax invoice (design: Invoice — the sale bill in full, PDF / WhatsApp, Pay) */
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { ApiError, qs } from '@/lib/api';
import { amt2, dmy, hm, mobile, rupees, todayIso } from '@/lib/format';
import { openPdf } from '@/lib/pdf';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { inWords } from '@/lib/words';
import { useTheme } from '@/theme';
import { Bar, Hdr, IB, T } from '@/ui/d';
import { Button, Logo, Txt } from '@/ui/kit';
import { ErrorView, Loading, Notice, Page } from '@/ui/layout';

type Line = { item: string; company: string; grade: string | null; lot: string | null; hsn: string | null; lustre: string | null; shade: string | null;
  boxes: number; cones: number; qty: number; gross: number | null; rate: number; taxable: number; gstRate: number };
type Inv = {
  id: number; number: string; date: string; dueDate: string | null; creditDays: number; irn: string | null; ackNo: string | null; ackDate: string | null;
  ewbNo: string | null; ewbValidTill: string | null; lrNo: string | null; lrDate: string | null; vehicleNo: string | null; transporter: string | null; transporterId: string | null;
  seller: { name: string; gstin: string | null; address: string }; buyer: { name: string; gstin: string | null; address: string };
  shipTo: { name: string; address: string; contact: string | null; mobile: string | null };
  sellerState: { name: string | null; code: string | null }; buyerState: { name: string | null; code: string | null };
  broker: string | null; partyPo: string | null; sauda: { id: number; number: string; part: number; parts: number } | null; terms: string[];
  placeOfSupply: string | null; interState: boolean; lines: Line[];
  taxable: number; cgst: number; sgst: number; igst: number; tcs: number; freight: number; roundOff: number; total: number;
  bank: { name: string | null; account: string | null; ifsc: string | null }; pending: number; paid: boolean;
};

const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const stateTxt = (s: { name: string | null; code: string | null }) => [s.name, s.code ? `code ${s.code}` : null].filter(Boolean).join(' · ') || '—';

function Bx({ children, h, right, filled }: { children: ReactNode; h?: string; right?: ReactNode; filled?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ borderWidth: 1, borderColor: filled ? 'transparent' : c.bd, backgroundColor: filled ? c.s1 : c.bg, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, gap: 6 }}>
      {h ? <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Txt size={11} lh={16} w={600} color="t3" style={{ letterSpacing: 0.66 }}>{h}</Txt>{right}</View> : null}
      {children}
    </View>
  );
}
const Kv = ({ k, v, bold, size = 13 }: { k: string; v: ReactNode; bold?: boolean; size?: number }) => (
  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
    <Txt size={size} w={bold ? 600 : 400} color={bold ? 't1' : 't3'}>{k}</Txt>
    {typeof v === 'string' ? <Txt size={size} w={bold ? 600 : 400} num style={{ textAlign: 'right', flexShrink: 1 }}>{v}</Txt> : v}
  </View>
);
/** .g2: two-column label / value grid */
function G2({ items }: { items: [string, string][] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, columnGap: 12 }}>
      {items.map(([k, v]) => (
        <View key={k} style={{ width: '47%' }}><Txt size={12} color="t3">{k}</Txt><Txt size={13} w={500} num>{v}</Txt></View>
      ))}
    </View>
  );
}

export default function InvoiceScreen() {
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { account } = useSession();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: v, error, loading, reload } = useApi<Inv>(account ? `/portal/invoice/${id}${qs({ accountId: account.id })}` : null);

  const pdf = async () => {
    if (!v || !account) return;
    setBusy(true); setMsg(null);
    try { await openPdf(`/portal/bills/${v.id}/pdf${qs({ accountId: account.id })}`, `${v.number}.pdf`); }
    catch (e) { setMsg(e instanceof ApiError ? e.message : 'Could not open the bill.'); } finally { setBusy(false); }
  };

  let due: { label: string; tone: 'green' | 'orange' | 'red' | 'gray' } | null = null;
  if (v) {
    if (v.paid) due = { label: 'Paid', tone: 'green' };
    else if (v.dueDate) {
      const d = days(todayIso(), v.dueDate);
      due = d > 0 ? { label: `Due in ${d} ${d === 1 ? 'day' : 'days'}`, tone: 'orange' } : d === 0 ? { label: 'Due today', tone: 'orange' } : { label: `${-d} ${d === -1 ? 'day' : 'days'} overdue`, tone: 'red' };
    }
  }
  const half = (r: number) => `${r / 2}%`;
  const gst = v?.lines[0]?.gstRate ?? 0;

  return (
    <Page
      header={
        <Hdr>
          <IB icon="left" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/customer/accounts'))} />
          <View style={{ flex: 1, minWidth: 0 }}><Txt size={17} w={600} numberOfLines={1}>Tax invoice · {v?.number ?? ''}</Txt><Txt size={12} color="t3">Original for recipient</Txt></View>
          <IB icon="whatsapp" label="Share on WhatsApp" onPress={busy ? undefined : () => void pdf()} />
        </Hdr>
      }
      footer={v ? (
        <Bar gap={10}>
          <Button large icon="download" title="PDF" loading={busy} onPress={() => void pdf()} style={{ flex: 1 }} />
          {v.paid ? <Button large primary title="Paid" disabled style={{ flex: 2 }} />
            : <Button large primary title={`Pay ${rupees(v.pending)}`} onPress={() => router.push({ pathname: '/customer/pay', params: { bills: String(v.id) } })} style={{ flex: 2 }} />}
        </Bar>
      ) : undefined}
      gap={10}>
      {msg ? <Notice tone="red" icon="alert" text={msg} /> : null}
      {loading && !v ? <Loading /> : error && !v ? <ErrorView error={error} onRetry={reload} /> : v ? (
        <>
          <Bx filled>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <View><Txt size={13} color="t3">Bill amount</Txt><Txt size={26} lh={32} w={600} num>₹ {amt2(v.total)}</Txt></View>
              {due ? <T tone={due.tone} label={due.label} /> : null}
            </View>
            <Txt size={12} color="t3">{inWords(v.total)}</Txt>
          </Bx>

          <Bx>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Logo size={36} />
              <View style={{ flex: 1 }}><Txt w={600}>{v.seller.name}</Txt><Txt size={12} color="t3">{v.seller.address}</Txt></View>
            </View>
            <Kv k="GSTIN" v={v.seller.gstin ?? '—'} />
            <Kv k="State" v={stateTxt(v.sellerState)} />
          </Bx>

          <Bx h="INVOICE DETAILS">
            <G2 items={[
              ['Invoice no.', v.number], ['Invoice date', dmy(v.date)],
              ['Sauda no.', v.sauda ? `${v.sauda.number}${v.sauda.parts > 1 ? ` · dispatch ${v.sauda.part} of ${v.sauda.parts}` : ''}` : '—'],
              ['Due date', v.dueDate ? `${dmy(v.dueDate)}${v.creditDays ? ` · ${v.creditDays} days` : ''}` : '—'],
              ['Place of supply', v.placeOfSupply ? `${v.buyerState.name ?? ''} (${v.placeOfSupply})`.trim() : '—'], ['Reverse charge', 'No'],
              ['Broker', v.broker ?? '—'], ['Party PO', v.partyPo ?? '—']
            ]} />
          </Bx>

          {v.irn ? (
            <Bx h="E-INVOICE">
              <View style={{ gap: 4 }}>
                <Txt size={12}><Txt size={12} color="t3">IRN </Txt>{v.irn.length > 12 ? `${v.irn.slice(0, 4)}…${v.irn.slice(-4)}` : v.irn}</Txt>
                {v.ackNo ? <Txt size={12} num><Txt size={12} color="t3">Ack no. </Txt>{v.ackNo.replace(/(\d{4})(?=\d)/g, '$1 ')}</Txt> : null}
                {v.ackDate ? <Txt size={12} num><Txt size={12} color="t3">Ack date </Txt>{dmy(String(v.ackDate).slice(0, 10))} {hm(v.ackDate)}</Txt> : null}
              </View>
            </Bx>
          ) : null}

          <Bx h="BILL TO">
            <Txt w={600}>{v.buyer.name}</Txt>
            {v.buyer.address ? <Txt size={13} color="t2">{v.buyer.address}</Txt> : null}
            <Kv k="GSTIN" v={v.buyer.gstin ?? '—'} />
            <Kv k="State" v={stateTxt(v.buyerState)} />
          </Bx>

          <Bx h="SHIP TO">
            <Txt w={600}>{v.shipTo.name}</Txt>
            {v.shipTo.address ? <Txt size={13} color="t2">{v.shipTo.address}</Txt> : null}
            {(v.shipTo.contact || v.shipTo.mobile) ? <Kv k="Contact" v={[v.shipTo.contact, v.shipTo.mobile ? mobile(v.shipTo.mobile) : null].filter(Boolean).join(' · ')} /> : null}
          </Bx>

          <Bx h="TRANSPORT & E-WAY BILL">
            <G2 items={[
              ['Transporter', v.transporter ?? '—'], ['Transporter ID', v.transporterId ?? '—'],
              ['LR no. · date', v.lrNo ? `${v.lrNo}${v.lrDate ? ` · ${dmy(v.lrDate)}` : ''}` : '—'], ['Vehicle no.', v.vehicleNo ?? '—'],
              ['E-way bill no.', v.ewbNo ? v.ewbNo.replace(/(\d{4})(\d{4})(\d{4})/, '$1 $2 $3') : '—'], ['Valid till', v.ewbValidTill ? dmy(String(v.ewbValidTill).slice(0, 10)) : '—']
            ]} />
          </Bx>

          {v.lines.map((l, i) => (
            <Bx key={i} h="ITEM" right={l.hsn ? <Txt size={12} color="t3">HSN {l.hsn}</Txt> : undefined}>
              <Txt w={600}>{i + 1} · {[l.company, l.item].filter(Boolean).join(' ')}{l.lustre ? ` · ${l.lustre.toLowerCase()}` : ''}</Txt>
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                {l.grade ? <T tone="gray" label={`Grade ${l.grade}`} /> : null}
                {l.lot ? <T tone="gray" label={`Lot ${l.lot}`} /> : null}
                <T tone="gray" label={l.shade ?? 'Raw white'} />
              </View>
              <View style={{ backgroundColor: c.s1, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12, gap: 6, marginTop: 4 }}>
                <Kv k={l.cones ? 'Boxes · cones' : 'Boxes'} v={l.cones ? `${l.boxes} · ${l.cones}` : String(l.boxes)} />
                {l.gross ? <Kv k="Gross weight" v={`${amt2(l.gross)} kg`} /> : null}
                {l.gross ? <Kv k="Tare (boxes + cones)" v={`${amt2(l.gross - l.qty)} kg`} /> : null}
                <Kv k="Net weight" v={<Txt size={13} w={600} num>{amt2(l.qty)} kg</Txt>} />
                <Kv k="Rate" v={`₹ ${amt2(l.rate)} /kg`} />
                <Kv k="Amount" v={amt2(l.taxable)} bold />
              </View>
            </Bx>
          ))}

          <Bx>
            <Kv k="Taxable value" v={amt2(v.taxable)} />
            {v.interState ? <Kv k={`IGST ${gst}%`} v={amt2(v.igst)} /> : <><Kv k={`CGST ${half(gst)}`} v={amt2(v.cgst)} /><Kv k={`SGST ${half(gst)}`} v={amt2(v.sgst)} /></>}
            {v.tcs ? <Kv k="TCS" v={amt2(v.tcs)} /> : null}
            <Kv k="Freight" v={amt2(v.freight)} />
            <Kv k="Round off" v={amt2(v.roundOff)} />
            <View style={{ borderTopWidth: 1, borderTopColor: c.bd, paddingTop: 8 }}><Kv k="Grand total" v={`₹ ${amt2(v.total)}`} bold size={15} /></View>
          </Bx>

          {v.bank.account ? (
            <Bx h="PAY TO">
              <Kv k="Account name" v={v.seller.name} />
              <Kv k="Account no." v={v.bank.account} />
              <Kv k="IFSC · bank" v={[v.bank.ifsc, v.bank.name].filter(Boolean).join(' · ')} />
              <Txt size={12} color="t3">Write {v.number} in the payment remark</Txt>
            </Bx>
          ) : null}

          <Bx h="TERMS">
            <View style={{ gap: 2 }}>
              {v.terms.map((t, i) => <Txt key={i} size={12} lh={18} color="t2">{i + 1}. {t}</Txt>)}
            </View>
          </Bx>

          <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, alignItems: 'flex-end' }}>
            <Txt size={12} color="t3">For {v.seller.name}</Txt>
            <View style={{ height: 32 }} />
            <Txt size={13} w={500}>Authorised signatory</Txt>
          </View>
        </>
      ) : null}
    </Page>
  );
}
