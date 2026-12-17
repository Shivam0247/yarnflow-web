/**
 * A register of the old Report Selection screen, printed (and sent on WhatsApp as a PDF, old Wh_FType REPORT):
 *   /print/registers?key&format&choice&from&to&companies&rate   (format "s:<RegId>" = a saved format of the old software)
 * The same rows, group sub-totals and totals as the Registers screen; landscape when the register is wide.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { YF_API } from '@/dc/api';

type R = Record<string, unknown>;
interface Col { k: string; l: string; t?: string; sum?: boolean }
interface Data { name?: string; format?: string; cols: Col[]; rows: R[]; group?: string; note?: string }

const dmy = (v: unknown) => { const s = String(v ?? '').slice(0, 10); const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); return m ? `${m[3]}-${m[2]}-${m[1]}` : String(v ?? ''); };
function fmt(v: unknown, t?: string) {
  if (v === null || v === undefined || v === '') return '';
  if (t === 'd') return dmy(v);
  const x = Number(v) || 0;
  if (t === 'n') return x.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (t === 'q') return x.toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  if (t === 'p') return x.toLocaleString('en-IN', { maximumFractionDigits: 4 });
  if (t === 'i') return String(Math.round(x));
  return String(v);
}
const isNum = (t?: string) => t === 'n' || t === 'q' || t === 'p' || t === 'i';

const css = (land: boolean) => `
@page{size:A4 ${land ? 'landscape' : 'portrait'};margin:10mm 8mm}
body{margin:0;background:#fff}
.rp{font:8.5pt Arial,'Liberation Sans',sans-serif;color:#000;background:#fff;padding:6mm 4mm}
.rp h1{font-size:13pt;margin:0;text-align:center}
.rp .tt{text-align:center;font-weight:700;font-size:10.5pt;margin:4px 0 2px}
.rp .per{text-align:center;font-size:9pt;margin-bottom:6px}
.rp table{border-collapse:collapse;width:100%}
.rp thead{display:table-header-group}
.rp th{border-top:1px solid #000;border-bottom:1px solid #000;padding:3px;text-align:left;font-weight:700;white-space:nowrap}
.rp td{padding:2px 3px;vertical-align:top;border-bottom:1px solid #e2e2e2}
.rp .r{text-align:right;white-space:nowrap}
.rp tr.gh td{font-weight:700;padding-top:6px;border-bottom:0}
.rp tr.gt td{border-top:1px dashed #000;font-weight:700}
.rp tr.tot td{border-top:1px solid #000;border-bottom:2px solid #000;font-weight:700}
.rp .bar{position:fixed;top:8px;right:8px}
.rp .bar button{font:13px Arial;padding:6px 12px;border:1px solid #999;background:#f3f3f3;border-radius:6px;cursor:pointer}
@media print{.rp .bar{display:none}.rp{padding:0}}
`;

export default function RegisterPrint() {
  const [sp] = useSearchParams();
  const [d, setD] = useState<Data | null>(null);
  const [cos, setCos] = useState('');
  const [err, setErr] = useState('');
  const from = sp.get('from') || '', to = sp.get('to') || '';
  useEffect(() => {
    (async () => {
      try {
        const api = YF_API as unknown as { get: (p: string, q?: R) => Promise<any> };
        const format = sp.get('format') || '';
        const companies = sp.get('companies') || '';
        const meta = await api.get('/registers/meta');
        const want = companies.split(',').map(Number);
        setCos((meta.companies as { id: number; name: string }[]).filter((c) => want.includes(c.id)).map((c) => c.name).join(', '));
        if (format.startsWith('s:')) {
          const x = await api.get('/saved-queries/' + format.slice(2) + '/data', { from, to, companies });
          const cols = (x.cols as R[]).filter((c) => c.show).sort((a, b) => Number(a.seq) - Number(b.seq)).map((c) => ({
            k: String(c.field), l: String(c.cap),
            t: c.dec === 0 ? 'i' : (c.dec != null || c.sum) && typeof (x.rows[0] || {})[String(c.field)] === 'number' ? (c.dec === 3 ? 'q' : 'n') : /date|dt$/i.test(String(c.field)) ? 'd' : undefined,
            sum: /sum/i.test(String(c.sum || ''))
          }));
          setD({ cols, rows: x.rows, name: x.name, format: x.name });
        } else {
          const q: R = { key: sp.get('key'), format, from, to, companies };
          if (sp.get('choice')) q.choice = sp.get('choice');
          if (sp.get('rate')) q.rate = sp.get('rate');
          setD(await api.get('/registers/run', q));
        }
      } catch (e) { setErr(String((e as Error)?.message ?? e)); }
    })();
  }, [sp, from, to]);
  if (err) return <div style={{ padding: 20, font: '14px Arial' }}>{err}</div>;
  if (!d) return <div style={{ padding: 20, font: '14px Arial' }}>Loading…</div>;
  const cols = d.cols;
  const sums = cols.filter((c) => c.sum);
  const gk = d.group && cols.some((c) => c.k === d.group) ? d.group : null;
  const body: { cls: string; cells: { v: string; r: boolean }[] }[] = [];
  const line = (x: R) => ({ cls: '', cells: cols.map((c) => ({ v: fmt(x[c.k], c.t), r: isNum(c.t) })) });
  if (gk) {
    let cur: string | null = null; let acc: R = {}; let n = 0;
    const close = () => { if (cur !== null) body.push({ cls: 'gt', cells: cols.map((c, i) => ({ v: i === 0 ? `Total of ${cur} (${n})` : c.sum ? fmt(acc[c.k], c.t) : '', r: !!c.sum })) }); };
    for (const x of d.rows) {
      const g = String(x[gk] ?? '');
      if (g !== cur) { close(); cur = g; n = 0; acc = {}; body.push({ cls: 'gh', cells: cols.map((_, i) => ({ v: i === 0 ? g : '', r: false })) }); }
      n++; sums.forEach((c) => { acc[c.k] = (Number(acc[c.k]) || 0) + (Number(x[c.k]) || 0); });
      body.push(line(x));
    }
    close();
  } else d.rows.forEach((x) => body.push(line(x)));
  const land = cols.length > 7;
  return (
    <div className="rp">
      <style>{css(land)}</style>
      <div className="bar"><button type="button" onClick={() => window.print()}>Print</button></div>
      <h1>{cos}</h1>
      <div className="tt">{d.name}{d.format && d.format !== d.name ? ' — ' + d.format : ''}</div>
      <div className="per">From {dmy(from)} To {dmy(to)}</div>
      <table>
        <thead><tr>{cols.map((c) => <th key={c.k} className={isNum(c.t) ? 'r' : ''}>{c.l}</th>)}</tr></thead>
        <tbody>
          {body.map((b, i) => <tr key={i} className={b.cls}>{b.cells.map((c, j) => <td key={j} className={c.r ? 'r' : ''}>{c.v}</td>)}</tr>)}
          <tr className="tot">{cols.map((c, i) => <td key={c.k} className={c.sum ? 'r' : ''}>{i === 0 ? `Total (${d.rows.length})` : c.sum ? fmt(d.rows.reduce((a, x) => a + (Number(x[c.k]) || 0), 0), c.t) : ''}</td>)}</tr>
        </tbody>
      </table>
    </div>
  );
}
