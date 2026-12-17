/**
 * Account ledger reports of the old Report Selection (Account Ledger menu), printed:
 *   /print/ledgers?format=<old format name>&from&to&companies&accounts&groups&onlyTxn&opening
 *   Account Multiple Ledger Details (old ACCLEDGER.rpt) · Account Groupwise Ledger Details / Summary ·
 *   Account Confirmation Ledger Details / Summary / TDS 194Q.
 * A4 portrait; one account to a page for the details and the confirmations, the header repeating on every page.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { YF_API } from '@/dc/api';

interface Entry { date: string; no: string; type: string; particulars: string; narration: string; chq: string; com: string; debit: number; credit: number; balance: number }
interface Acc { id: number; name: string; code: string; group: string; groupId: number; address: string; city: string; state: string; pincode: string; gstin: string; pan: string; mobile: string; opening: number; debit: number; credit: number; closing: number; entries: Entry[]; tds: null | { taxable: number; net: number; tds: number; rate: number; bills: number } }
interface Data { from: string; to: string; company: { name: string; address: string; gstin: string; pan: string; phone: string }; accounts: Acc[] }

const amt = (v: number) => (Math.round((Number(v) || 0) * 100 + (v >= 0 ? 1e-7 : -1e-7)) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const drcr = (v: number) => (Math.abs(v) < 0.005 ? '0.00' : amt(Math.abs(v)) + (v > 0 ? ' Dr' : ' Cr'));
const dmy = (iso: string) => { const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const TYPE: Record<string, string> = { SALE_BILL: 'Sales', PURCHASE_BILL: 'Purchase', RECEIPT: 'Receipt', PAYMENT: 'Payment', JOURNAL: 'Journal', DEBIT_NOTE: 'Debit Note', CREDIT_NOTE: 'Credit Note', SALE_RETURN: 'Sale Return', PURCHASE_RETURN: 'Purchase Return', GENERAL_SALE: 'Gen. Sales', GENERAL_PURCHASE: 'Gen. Purchase', OPENING_BALANCE: 'Opening', CONTRA: 'Contra', INTEREST_DEBIT_NOTE: 'Debit Note', RECEIPT_RETURN: 'Rec. Return', PAYMENT_RETURN: 'Pay. Return' };

const CSS = `
@page{size:A4 portrait;margin:12mm 10mm}
body{margin:0;background:#fff}
.lp{font:9pt Arial,'Liberation Sans',sans-serif;color:#000;background:#fff;max-width:190mm;margin:0 auto;padding:6mm 0}
.lp .pg{page-break-after:always;break-after:page}
.lp .pg:last-child{page-break-after:auto;break-after:auto}
.lp h1{font-size:14pt;margin:0;text-align:center}
.lp .ca{text-align:center;font-size:8.5pt;margin-top:2px}
.lp .tt{text-align:center;font-weight:700;font-size:11pt;margin:6px 0 2px;text-decoration:underline}
.lp .per{text-align:center;font-size:9pt;margin-bottom:6px}
.lp .ah{border-top:1px solid #000;border-bottom:1px solid #000;padding:4px 2px;margin-bottom:2px}
.lp .ah b{font-size:10.5pt}
.lp table{border-collapse:collapse;width:100%}
.lp thead th{border-top:1px solid #000;border-bottom:1px solid #000;padding:3px 3px;text-align:left;font-weight:700}
.lp thead{display:table-header-group}
.lp td{padding:2px 3px;vertical-align:top}
.lp .r{text-align:right;white-space:nowrap}
.lp .nw{white-space:nowrap}
.lp .sm{font-size:8pt;color:#222}
.lp tr.tot td{border-top:1px solid #000;font-weight:700}
.lp tr.cl td{border-top:1px solid #000;border-bottom:2px solid #000;font-weight:700}
.lp tr.gh td{font-weight:700;padding-top:6px;text-decoration:underline}
.lp tr.gt td{border-top:1px dashed #000;font-weight:700}
.lp .letter p{margin:6px 0;line-height:1.45}
.lp .sig{display:flex;justify-content:space-between;margin-top:40px}
.lp .sig div{width:45%;border-top:1px solid #000;padding-top:4px;text-align:center}
.lp .bar{position:fixed;top:8px;right:8px;display:flex;gap:6px}
.lp .bar button{font:13px Arial;padding:6px 12px;border:1px solid #999;background:#f3f3f3;border-radius:6px;cursor:pointer}
@media print{.lp .bar{display:none}.lp{padding:0}}
`;

function Head({ d, title }: { d: Data; title: string }) {
  return (<>
    <h1>{d.company.name}</h1>
    <div className="ca">{d.company.address}{d.company.gstin ? ' · GSTIN : ' + d.company.gstin : ''}</div>
    <div className="tt">{title}</div>
    <div className="per">From {dmy(d.from)} To {dmy(d.to)}</div>
  </>);
}

function LedgerTable({ a, from, showCom }: { a: Acc; from: string; showCom: boolean }) {
  return (
    <table>
      <thead><tr><th style={{ width: '13%' }}>Date</th><th style={{ width: '15%' }}>Vch. No.</th><th>Particulars</th><th className="r" style={{ width: '13%' }}>Debit</th><th className="r" style={{ width: '13%' }}>Credit</th><th className="r" style={{ width: '15%' }}>Balance</th></tr></thead>
      <tbody>
        <tr><td className="nw">{dmy(from)}</td><td></td><td><b>Opening Balance</b></td><td className="r">{a.opening > 0 ? amt(a.opening) : ''}</td><td className="r">{a.opening < 0 ? amt(-a.opening) : ''}</td><td className="r">{drcr(a.opening)}</td></tr>
        {a.entries.map((e, i) => (
          <tr key={i}>
            <td className="nw">{dmy(e.date)}</td>
            <td className="nw">{e.no}<div className="sm">{TYPE[e.type] ?? e.type}{showCom && e.com ? ' · ' + e.com : ''}</div></td>
            <td>{e.particulars}{e.chq ? <span className="sm"> · Chq {e.chq}</span> : null}{e.narration.trim() ? <div className="sm">{e.narration.trim()}</div> : null}</td>
            <td className="r">{e.debit ? amt(e.debit) : ''}</td><td className="r">{e.credit ? amt(e.credit) : ''}</td><td className="r">{drcr(e.balance)}</td>
          </tr>
        ))}
        <tr className="tot"><td></td><td></td><td>Total</td><td className="r">{amt(a.debit + Math.max(a.opening, 0))}</td><td className="r">{amt(a.credit + Math.max(-a.opening, 0))}</td><td></td></tr>
        <tr className="cl"><td></td><td></td><td>Closing Balance</td><td className="r">{a.closing < 0 ? amt(-a.closing) : ''}</td><td className="r">{a.closing > 0 ? amt(a.closing) : ''}</td><td className="r">{drcr(a.closing)}</td></tr>
      </tbody>
    </table>
  );
}

function AccHead({ a }: { a: Acc }) {
  return (<div className="ah"><b>{a.name}</b>{a.code ? <span className="sm"> ({a.code})</span> : null} <span className="sm">· {a.group}</span>
    {a.address || a.city ? <div className="sm">{[a.address, a.city, a.state, a.pincode].filter(Boolean).join(', ')}</div> : null}
    {a.gstin || a.pan ? <div className="sm">{a.gstin ? 'GSTIN : ' + a.gstin : ''}{a.gstin && a.pan ? '   ' : ''}{a.pan ? 'PAN : ' + a.pan : ''}</div> : null}</div>);
}

function Letter({ d, a, children }: { d: Data; a: Acc; children?: ReactNode }) {
  const bal = a.closing;
  return (
    <div className="letter">
      <p>To,<br /><b>{a.name}</b><br />{[a.address, a.city, a.state, a.pincode].filter(Boolean).join(', ')}{a.gstin ? <><br />GSTIN : {a.gstin}</> : null}</p>
      <p><b>Sub : Confirmation of Accounts for the period {dmy(d.from)} to {dmy(d.to)}</b></p>
      <p>Dear Sir / Madam,</p>
      <p>As per our books of accounts, the balance of your account as on {dmy(d.to)} is <b>Rs. {amt(Math.abs(bal))} {Math.abs(bal) < 0.005 ? '' : bal > 0 ? 'Debit (receivable from you)' : 'Credit (payable to you)'}</b>.
        Kindly confirm the same by signing and returning a copy of this letter. If there is any difference, please send us your statement of account.</p>
      {children}
      <div className="sig"><div>For {d.company.name}<br /><br />Authorised Signatory</div><div>Confirmed, for {a.name}<br /><br />Signature &amp; Seal</div></div>
    </div>
  );
}

export default function LedgerPrint() {
  const [sp] = useSearchParams();
  const format = sp.get('format') || 'Account Multiple Ledger Details';
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const tds = format === 'Account Confirmation TDS 194Q';
  const detail = format.endsWith('Details');
  useEffect(() => {
    const p: Record<string, string> = {};
    for (const k of ['from', 'to', 'companies', 'accounts', 'groups', 'onlyTxn', 'opening']) { const v = sp.get(k); if (v) p[k] = v; }
    p.detail = detail ? '1' : '0';
    document.title = format;
    YF_API.get<Data>(tds ? '/ledger-reports/tds194q' : '/ledger-reports/data', p).then(setD).catch((e) => setErr(YF_API.message(e)));
  }, [sp, format, detail, tds]);
  if (err) return <div style={{ padding: 30, font: '14px Arial', color: '#b91c1c' }}>{err}</div>;
  if (!d) return <div style={{ padding: 30, font: '14px Arial' }}>Loading…</div>;
  const showCom = (sp.get('companies') ?? '').split(',').filter(Boolean).length > 1;
  const bar = <div className="bar"><button onClick={() => window.print()}>Print / Save PDF</button></div>;
  if (!d.accounts.length) return <div className="lp"><style>{CSS}</style>{bar}<Head d={d} title={format} /><p style={{ textAlign: 'center' }}>No account has entries for this selection.</p></div>;

  if (format === 'Account Groupwise Ledger Summary') {
    const groups: { name: string; rows: Acc[] }[] = [];
    for (const a of d.accounts) { let g = groups[groups.length - 1]; if (!g || g.name !== a.group) { g = { name: a.group, rows: [] }; groups.push(g); } g.rows.push(a); }
    const s = (rs: Acc[], k: 'opening' | 'debit' | 'credit' | 'closing') => rs.reduce((x, a) => x + a[k], 0);
    return (
      <div className="lp"><style>{CSS}</style>{bar}<Head d={d} title="Account Groupwise Ledger Summary" />
        <table>
          <thead><tr><th>Account Name</th><th className="r">Opening</th><th className="r">Debit</th><th className="r">Credit</th><th className="r">Closing</th></tr></thead>
          <tbody>
            {groups.map((g) => [
              <tr className="gh" key={'h' + g.name}><td colSpan={5}>{g.name}</td></tr>,
              ...g.rows.map((a) => <tr key={a.id}><td>{a.name}</td><td className="r">{drcr(a.opening)}</td><td className="r">{amt(a.debit)}</td><td className="r">{amt(a.credit)}</td><td className="r">{drcr(a.closing)}</td></tr>),
              <tr className="gt" key={'t' + g.name}><td>Total of {g.name} ({g.rows.length})</td><td className="r">{drcr(s(g.rows, 'opening'))}</td><td className="r">{amt(s(g.rows, 'debit'))}</td><td className="r">{amt(s(g.rows, 'credit'))}</td><td className="r">{drcr(s(g.rows, 'closing'))}</td></tr>
            ])}
            <tr className="cl"><td>Grand Total ({d.accounts.length})</td><td className="r">{drcr(s(d.accounts, 'opening'))}</td><td className="r">{amt(s(d.accounts, 'debit'))}</td><td className="r">{amt(s(d.accounts, 'credit'))}</td><td className="r">{drcr(s(d.accounts, 'closing'))}</td></tr>
          </tbody>
        </table>
      </div>
    );
  }

  const confirm = format.startsWith('Account Confirmation');
  const title = confirm ? 'Account Confirmation' : format.includes('Groupwise') ? 'Ledger Account (Groupwise)' : 'Ledger Account';
  return (
    <div className="lp"><style>{CSS}</style>{bar}
      {d.accounts.map((a) => (
        <div className="pg" key={a.id}>
          <Head d={d} title={title} />
          {confirm ? (
            <Letter d={d} a={a}>
              {tds && a.tds ? (
                <table style={{ margin: '8px 0' }}><tbody>
                  <tr><td>Purchases from you (taxable value), {a.tds.bills} bill(s)</td><td className="r">{amt(a.tds.taxable)}</td></tr>
                  <tr><td>Purchases including GST</td><td className="r">{amt(a.tds.net)}</td></tr>
                  <tr><td>TDS deducted u/s 194Q{a.tds.rate ? ' @ ' + a.tds.rate + '%' : ''}</td><td className="r">{amt(a.tds.tds)}</td></tr>
                  <tr className="tot"><td>Closing balance as on {dmy(d.to)}</td><td className="r">{drcr(a.closing)}</td></tr>
                </tbody></table>
              ) : null}
              {detail ? <LedgerTable a={a} from={d.from} showCom={showCom} /> : !tds ? (
                <table style={{ margin: '8px 0' }}><tbody>
                  <tr><td>Opening balance as on {dmy(d.from)}</td><td className="r">{drcr(a.opening)}</td></tr>
                  <tr><td>Debit during the period</td><td className="r">{amt(a.debit)}</td></tr>
                  <tr><td>Credit during the period</td><td className="r">{amt(a.credit)}</td></tr>
                  <tr className="tot"><td>Closing balance as on {dmy(d.to)}</td><td className="r">{drcr(a.closing)}</td></tr>
                </tbody></table>
              ) : null}
            </Letter>
          ) : (<><AccHead a={a} /><LedgerTable a={a} from={d.from} showCom={showCom} /></>)}
        </div>
      ))}
    </div>
  );
}
