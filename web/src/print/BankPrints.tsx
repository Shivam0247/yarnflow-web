/**
 * Prints of the bank / cash form (old FrmBankMst tool bar):
 *   VoucherPrint — Voucher Print of a bank / cash receipt or payment (book report BANK_CASH_PAYMENT_VOUCHER): the
 *                  company, voucher no / date, party and its address, bank / cash account, mode, cheque, the bills it
 *                  adjusted and the Add/Less booked, amount in figures and words, remark, the four signatures;
 *                  Original and Duplicate copy on one page.
 *   SlipPrint    — /print/bank-slip?type&bankAccountId&slipNo: the bank deposit slip (BANK_SLIP.RPT) of one slip no.
 *   ChequePrint  — /print/cheques?bankAccountId&from&to: the cheque payments between two dates, each on a CTS-2010
 *                  cheque leaf (202 × 92 mm: date boxes, payee, rupees in words, amount, A/C PAYEE, "For" company);
 *                  tick the cheques to print; the leaf can be moved (top / left, mm) to suit the printer, kept per bank.
 */
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { YF_API } from '@/dc/api';
import { inWords } from './words';

type Row = Record<string, any>;
const n = (v: unknown) => Number(v ?? 0) || 0;
const inr = (v: unknown) => n(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = (s: unknown) => YF_API.dmy(s ? String(s) : '');
const printName = (p: Row | null) => (p?.printName || String(p?.name ?? '').replace(/\s*\(.*$/, '')).trim();

const BAR = `
html, body { background: #e9e9e9 !important; }
.bp-root { font-family: Arial, Helvetica, sans-serif; color: #000; padding: 52px 0 30px; }
.bp-bar { position: fixed; top: 0; left: 0; right: 0; height: 40px; background: #1b1b1b; display: flex; gap: 10px; align-items: center; padding: 0 16px; z-index: 5; color: #ddd; font-size: 13px; }
.bp-bar button { background: #2f6fed; color: #fff; border: 0; border-radius: 6px; padding: 6px 12px; font-size: 13px; cursor: pointer; }
.bp-bar button + button { background: #444; }
.bp-bar input { width: 56px; height: 26px; border-radius: 5px; border: 1px solid #555; background: #2a2a2a; color: #eee; padding: 0 6px; }
.bp-page { width: 920px; margin: 0 auto 16px; background: #fff; padding: 26px 46px; box-sizing: border-box; font-size: 12px; }
.bp-page * { box-sizing: border-box; }
.vbox { border: 1.3px solid #000; padding: 0; margin-bottom: 18px; }
.vrow { display: flex; border-bottom: 1px solid #000; }
.vrow > div { padding: 4px 8px; }
.vt { width: 100%; border-collapse: collapse; }
.vt th, .vt td { border: 1px solid #000; padding: 3px 6px; font-size: 11.5px; }
.vt th { background: #f2f2f2; }
.r { text-align: right; } .c { text-align: center; } .b { font-weight: bold; }
.sign { display: flex; justify-content: space-between; padding: 34px 10px 6px; font-weight: bold; font-size: 11px; }
.cut { border-top: 1px dashed #777; margin: 14px 0; }
@media print {
  html, body { background: #fff !important; }
  .bp-bar, .no-print { display: none !important; }
  .bp-root { padding: 0; }
  .bp-page { margin: 0; box-shadow: none; page-break-after: always; }
}
`;

function useData<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { if (url) YF_API.get<T>(url).then(setData).catch((e) => setErr(YF_API.message(e))); }, [url]);
  return { data, err };
}

/* ---------------------------------------------------------------- voucher print */
const TITLES: Record<string, string> = { RECEIPT: 'RECEIPT VOUCHER', PAYMENT: 'PAYMENT VOUCHER', RECEIPT_RETURN: 'RECEIPT RETURN VOUCHER', CONTRA: 'CONTRA VOUCHER' };

export function VoucherPrint({ d }: { d: Row }) {
  const copies = ['Original Copy', 'Duplicate Copy'];
  return (
    <div className="bp-page">
      <style>{BAR}</style>
      {copies.map((c, i) => (
        <div key={c}>
          {i > 0 && <div className="cut" />}
          <VoucherCopy d={d} copy={c} />
        </div>
      ))}
    </div>
  );
}

function VoucherCopy({ d, copy }: { d: Row; copy: string }) {
  const { doc, company, party } = d;
  const x = doc.extra ?? {};
  const cash = /CASH/i.test(String(doc.bankAccountName ?? '')) || x.modeName === 'CASH';
  const title = (cash ? 'CASH ' : 'BANK ') + (TITLES[doc.type] ?? 'VOUCHER');
  const amt = Math.abs(n(doc.amount || doc.netAmount));
  const allocs: Row[] = doc.allocations ?? [];
  const deds: Row[] = doc.deductions ?? [];
  const isRec = doc.type === 'RECEIPT';
  return (
    <div className="vbox">
      <div style={{ position: 'relative', textAlign: 'center', padding: '6px 0 4px', borderBottom: '1px solid #000' }}>
        <div className="b" style={{ letterSpacing: 4, wordSpacing: 12, fontSize: 12 }}>{title}</div>
        <div className="b" style={{ fontSize: 18 }}>{company?.name}</div>
        <div style={{ fontSize: 10.5 }}>{[company?.address1, company?.address2, company?.city].filter(Boolean).join(', ')}</div>
        <div className="b" style={{ position: 'absolute', right: 10, top: 6, fontSize: 11 }}>{copy}</div>
      </div>
      <div className="vrow">
        <div style={{ flex: 1 }}><span className="b">{cash ? 'Cash A/c :' : 'Bank A/c :'}</span> {doc.bankAccountName ?? ''}</div>
        <div style={{ width: 230 }}><span className="b">No. :</span> {doc.number}</div>
        <div style={{ width: 170 }}><span className="b">Date :</span> {dmy(doc.date)}</div>
      </div>
      <div className="vrow" style={{ minHeight: 54 }}>
        <div style={{ flex: 1 }}>
          <div><span className="b">{isRec ? 'Received From' : 'Paid To'} M/s,</span> {printName(party) || doc.partyName}</div>
          <div style={{ paddingLeft: 40, fontSize: 11 }}>{[party?.address1, party?.address2, party?.city].filter(Boolean).join(', ')}</div>
          {party?.gstin ? <div style={{ fontSize: 11 }}><span className="b">GSTIN :</span> {party.gstin}</div> : null}
        </div>
        <div style={{ width: 400, fontSize: 11.5 }}>
          <div><span className="b">Mode :</span> {x.modeName || doc.mode || ''} {doc.instrumentNo ? <><span className="b">  Cheque No :</span> {doc.instrumentNo}</> : null}</div>
          {doc.instrumentDate ? <div><span className="b">Cheque Date :</span> {dmy(doc.instrumentDate)}</div> : null}
          {x.partyBank ? <div><span className="b">Party Bank :</span> {x.partyBank}</div> : null}
          {x.slipNo ? <div><span className="b">Slip No :</span> {x.slipNo}</div> : null}
        </div>
      </div>
      <div style={{ padding: 8 }}>
        <table className="vt">
          <thead><tr><th style={{ width: 40 }}>Sr.</th><th>Bill No</th><th style={{ width: 100 }}>Bill Date</th><th style={{ width: 130 }} className="r">Bill Amount</th><th style={{ width: 130 }} className="r">Adjusted</th></tr></thead>
          <tbody>
            {allocs.length ? allocs.map((a, i) => (
              <tr key={i}><td className="c">{i + 1}</td><td>{a.number}</td><td className="c">{dmy(a.date)}</td><td className="r">{a.net ? inr(a.net) : ''}</td><td className="r">{inr(Math.abs(n(a.amount)))}</td></tr>
            )) : <tr><td className="c">1</td><td colSpan={3}>On Account</td><td className="r">{inr(amt)}</td></tr>}
            {deds.map((j, i) => (
              <tr key={'d' + i}><td /><td colSpan={3} style={{ fontSize: 11 }}>{j.dc === 'D' ? 'Add' : 'Less'} : {j.accountName} ({j.billNo}){j.noteNumber ? ` — ${j.noteType === 'DEBIT_NOTE' ? 'Debit' : 'Credit'} Note ${j.noteNumber}` : ''}</td><td className="r">{inr(j.amount)}</td></tr>
            ))}
            <tr><td colSpan={4} className="r b">Total Amount :</td><td className="r b">{inr(amt)}</td></tr>
          </tbody>
        </table>
        <div className="b" style={{ marginTop: 6 }}>{inWords(amt)}</div>
        {(doc.remark || doc.narration) ? <div style={{ marginTop: 4 }}><span className="b">Remarks :</span> {String(doc.remark || doc.narration)}</div> : null}
      </div>
      <div className="sign"><span>PREPARED BY{d.user ? ` : ${d.user}` : ''}</span><span>CHECKED BY</span><span>RECEIVER'S SIGN</span><span>AUTH.SIGN :</span></div>
    </div>
  );
}

/* ---------------------------------------------------------------- bank deposit slip */
export function SlipPrint() {
  const [sp] = useSearchParams();
  const url = `/print/bank-slip?type=${encodeURIComponent(sp.get('type') ?? 'RECEIPT')}&bankAccountId=${encodeURIComponent(sp.get('bankAccountId') ?? '')}&slipNo=${encodeURIComponent(sp.get('slipNo') ?? '')}`;
  const { data, err } = useData<Row>(url);
  useEffect(() => { if (data) document.title = `Bank Slip ${data.slipNo}`; }, [data]);
  if (err) return <div style={{ padding: 40, color: '#b00', fontFamily: 'Arial' }}>{err}</div>;
  if (!data) return <div style={{ padding: 40, fontFamily: 'Arial' }}>Loading…</div>;
  const rows: Row[] = data.rows ?? [];
  const tot = rows.reduce((a, r) => a + Math.abs(n(r.amount)), 0);
  const date = rows.length ? dmy(rows[rows.length - 1].date) : '';
  return (
    <div className="bp-root">
      <style>{BAR}</style>
      <div className="bp-bar"><button onClick={() => window.print()}>Print / Save as PDF</button><button onClick={() => history.back()}>Back</button><span>Slip No {data.slipNo} · {rows.length} cheque{rows.length === 1 ? '' : 's'}</span></div>
      <div className="bp-page">
        <div style={{ textAlign: 'center', borderBottom: '1.3px solid #000', paddingBottom: 6 }}>
          <div className="b" style={{ fontSize: 13, letterSpacing: 4, wordSpacing: 12 }}>BANK DEPOSIT SLIP</div>
          <div className="b" style={{ fontSize: 16 }}>{data.bank?.name}</div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 2px' }}>
          <div><span className="b">Account Name :</span> {data.company?.name}{data.bank?.acNo ? <><br /><span className="b">A/c No. :</span> {data.bank.acNo}</> : null}</div>
          <div style={{ textAlign: 'right' }}><span className="b">Slip No. :</span> {data.slipNo}<br /><span className="b">Date :</span> {date}</div>
        </div>
        <table className="vt">
          <thead><tr><th style={{ width: 40 }}>Sr.</th><th>Party Name</th><th style={{ width: 190 }}>Drawn On (Bank)</th><th style={{ width: 110 }}>Cheque No.</th><th style={{ width: 90 }}>Ch. Date</th><th style={{ width: 120 }} className="r">Amount</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id}><td className="c">{i + 1}</td><td>{String(r.party ?? '').replace(/\s*\(.*$/, '')}</td><td>{r.partyBank ?? ''}</td><td className="c">{r.chequeNo ?? ''}</td><td className="c">{dmy(r.chequeDate || r.date)}</td><td className="r">{inr(Math.abs(n(r.amount)))}</td></tr>
            ))}
            {!rows.length && <tr><td colSpan={6} className="c">No entry with this slip no</td></tr>}
            <tr><td colSpan={5} className="r b">Total ({rows.length}) :</td><td className="r b">{inr(tot)}</td></tr>
          </tbody>
        </table>
        <div className="b" style={{ marginTop: 6 }}>{inWords(tot)}</div>
        <div className="sign" style={{ paddingTop: 50 }}><span>DEPOSITOR'S SIGN</span><span>CASHIER</span><span>OFFICER</span></div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- cheque leaves */
const MM = 3.7795; // px per mm at 96 dpi
export function ChequePrint() {
  const [sp] = useSearchParams();
  const bankId = sp.get('bankAccountId') ?? '';
  const url = `/print/cheques?bankAccountId=${encodeURIComponent(bankId)}&from=${encodeURIComponent(sp.get('from') ?? '')}&to=${encodeURIComponent(sp.get('to') ?? '')}`;
  const { data, err } = useData<Row>(url);
  const key = 'yf-chq-pos-' + bankId;
  const [pos, setPos] = useState<{ top: number; left: number }>(() => { try { return JSON.parse(localStorage.getItem(key) || '') || { top: 0, left: 0 }; } catch { return { top: 0, left: 0 }; } });
  const [sel, setSel] = useState<Record<string, boolean>>({});
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(pos)); } catch { /* storage off */ } }, [pos, key]);
  useEffect(() => { if (data) { const s: Record<string, boolean> = {}; (data.rows ?? []).forEach((r: Row) => { s[r.id] = true; }); setSel(s); document.title = 'Cheque Print'; } }, [data]);
  const rows: Row[] = useMemo(() => data?.rows ?? [], [data]);
  if (err) return <div style={{ padding: 40, color: '#b00', fontFamily: 'Arial' }}>{err}</div>;
  if (!data) return <div style={{ padding: 40, fontFamily: 'Arial' }}>Loading…</div>;
  const chosen = rows.filter((r) => sel[r.id]);
  const css = BAR + `
.chq-list { width: 920px; margin: 0 auto 16px; background: #fff; padding: 10px 16px; font-size: 12px; }
.leaf { width: ${202 * MM}px; height: ${92 * MM}px; position: relative; margin: 0 auto 18px; background: #fff; outline: 1px dashed #bbb; font-family: Arial, Helvetica, sans-serif; }
.leaf .f { position: absolute; white-space: nowrap; font-size: 14px; font-weight: bold; }
.leaf .dt span { display: inline-block; width: ${5.1 * MM}px; text-align: center; letter-spacing: 0; }
.leaf .ac { transform: rotate(-30deg); font-size: 11px; border-top: 1.4px solid #000; border-bottom: 1.4px solid #000; padding: 1px 6px; }
@media print { .chq-list { display: none; } .leaf { outline: 0; margin: 0; page-break-after: always; } @page { size: 202mm 92mm; margin: 0; } }
`;
  const at = (topMm: number, leftMm: number) => ({ top: (topMm + pos.top) * MM, left: (leftMm + pos.left) * MM });
  return (
    <div className="bp-root">
      <style>{css}</style>
      <div className="bp-bar">
        <button onClick={() => window.print()}>Print cheques ({chosen.length})</button><button onClick={() => history.back()}>Back</button>
        <span>{data.bank?.name} ·</span>
        <span>From</span><input type="date" style={{ width: 140 }} defaultValue={String(data.from)} onChange={(e) => { if (e.target.value) { const u = new URLSearchParams(window.location.search); u.set('from', e.target.value); window.location.search = u.toString(); } }} />
        <span>To</span><input type="date" style={{ width: 140 }} defaultValue={String(data.to)} onChange={(e) => { if (e.target.value) { const u = new URLSearchParams(window.location.search); u.set('to', e.target.value); window.location.search = u.toString(); } }} />
        <span style={{ marginLeft: 'auto' }}>Move leaf (mm): top</span><input type="number" step="0.5" value={pos.top} onChange={(e) => setPos({ ...pos, top: Number(e.target.value) || 0 })} />
        <span>left</span><input type="number" step="0.5" value={pos.left} onChange={(e) => setPos({ ...pos, left: Number(e.target.value) || 0 })} />
      </div>
      <div className="chq-list no-print">
        <table className="vt">
          <thead><tr><th style={{ width: 34 }}><input type="checkbox" checked={chosen.length === rows.length && rows.length > 0} onChange={(e) => { const s: Record<string, boolean> = {}; rows.forEach((r) => { s[r.id] = e.target.checked; }); setSel(s); }} /></th><th>Voucher No</th><th>Date</th><th>Cheque No</th><th>Party</th><th className="r">Amount</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}><td className="c"><input type="checkbox" checked={!!sel[r.id]} onChange={(e) => setSel({ ...sel, [r.id]: e.target.checked })} /></td><td>{r.number}</td><td className="c">{dmy(r.date)}</td><td className="c">{r.chequeNo}</td><td>{String(r.party ?? '').replace(/\s*\(.*$/, '')}</td><td className="r">{inr(Math.abs(n(r.amount)))}</td></tr>
            ))}
            {!rows.length && <tr><td colSpan={6} className="c">No cheque payment of this bank in these dates</td></tr>}
          </tbody>
        </table>
      </div>
      {chosen.map((r) => {
        const amt = Math.abs(n(r.amount));
        const d = dmy(r.chequeDate || r.date).replace(/-/g, '');
        const words = inWords(amt).replace(/^RUPEES\s+/, '');
        const cut = words.length > 62 ? words.lastIndexOf(' ', 62) : -1;
        return (
          <div className="leaf" key={r.id}>
            <div className="f ac" style={at(6, 6)}>A/C PAYEE</div>
            <div className="f dt" style={at(7, 152.4)}>{d.split('').map((c, i) => <span key={i}>{c}</span>)}</div>
            <div className="f" style={at(19, 20)}>{String(r.party ?? '').replace(/\s*\(.*$/, '')}</div>
            <div className="f" style={{ ...at(27.5, 32), fontSize: 12.5 }}>{cut > 0 ? words.slice(0, cut) : words}</div>
            {cut > 0 && <div className="f" style={{ ...at(35, 10), fontSize: 12.5 }}>{words.slice(cut + 1)}</div>}
            <div className="f" style={{ ...at(35.5, 160), fontSize: 15 }}>{amt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/-</div>
            <div className="f" style={{ ...at(54, 138), fontSize: 11 }}>For {data.company?.name}</div>
          </div>
        );
      })}
    </div>
  );
}
