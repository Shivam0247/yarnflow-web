// The old "Upload Document" window (FrmFileUpload / DocMst), opened from a bill, an order or a party group / broker:
// the files kept against that record, each with Open and Remove, and Upload (Ctrl+S) to add more. Files stay on the
// server, so everyone in the office sees the same documents (the old program kept them in a shared folder).
import { useCallback, useEffect, useRef, useState } from 'react';
import { YF_API as api } from '@/dc/api';

const CSS = `
.ud-ov{position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.38);display:flex;align-items:flex-start;justify-content:center;padding:9vh 16px 16px}
.ud{background:var(--pop,#fff);color:var(--t1,#111);border:1px solid var(--bd2,#ccc);border-radius:12px;box-shadow:0 24px 60px rgba(0,0,0,.3);width:720px;max-width:100%;max-height:80vh;display:flex;flex-direction:column}
.ud-h{display:flex;align-items:baseline;gap:10px;padding:14px 16px 10px;border-bottom:1px solid var(--bd,#ddd)}
.ud-h b{font-size:15px}.ud-h span{color:var(--t3,#777);font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ud-b{overflow:auto;padding:6px 16px 4px;min-height:120px}
.ud-ov .ud table{width:100%;min-width:100%;table-layout:auto;border-collapse:collapse;font-size:13px}
.ud th{position:sticky;top:0;background:var(--pop,#fff);text-align:left;font-weight:600;color:var(--t2,#444);padding:7px 6px;border-bottom:1px solid var(--bd,#ddd)}
.ud td{padding:7px 6px;border-bottom:1px solid var(--bd,#eee);vertical-align:middle}
.ud td.r,.ud th.r{text-align:right}.ud td.nm{word-break:break-all}
.ud tr.on td{background:var(--s2,rgba(0,0,0,.05))}
.ud .lk{background:none;border:0;padding:0;font:inherit;color:var(--ib,#2563eb);cursor:pointer;text-decoration:underline}
.ud .lk.no{color:#dc2626}.ud .lk:disabled{opacity:.5;cursor:default}
.ud-e{color:var(--t3,#777);text-align:center;padding:26px 0;font-size:13px}
.ud-f{display:flex;align-items:center;gap:8px;padding:10px 16px 14px;border-top:1px solid var(--bd,#ddd)}
.ud-f .msg{flex:1;font-size:12.5px;color:var(--t2,#444)}.ud-f .msg.err{color:#dc2626}.ud-f .msg.ok{color:#16a34a}
.ud .btn{display:inline-flex;align-items:center;gap:7px;height:32px;padding:0 12px;border-radius:8px;border:0;font-size:13.5px;font-weight:500;cursor:pointer;white-space:nowrap;background:var(--s2,#eee);color:var(--t1,#111)}
.ud .btn.pr{background:var(--ib,#2563eb);color:var(--it,#fff)}.ud .btn:disabled{opacity:.55;cursor:default}
.ud kbd{font:inherit;font-size:11px;opacity:.75}
.ud-drop{outline:2px dashed var(--ib,#2563eb);outline-offset:-6px}
`;

const ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.xls,.xlsx,.doc,.docx,.csv,.txt';
const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const when = (d) => { try { return new Date(d).toLocaleString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };

/** entity: 'voucher' | 'account' | 'person'; id: its id; title: what the window is for (e.g. "Purchase Bill PUR/12") */
export default function UploadDocument({ entity, id, title, onClose }) {
  const [rows, setRows] = useState(null);
  const [msg, setMsg] = useState({ t: '', c: '' });
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState(0);
  const [drop, setDrop] = useState(false);
  const pick = useRef(null);
  const box = useRef(null);

  const load = useCallback(async () => {
    try { setRows(await api.get('/attachments', { entity, id })); } catch (e) { setRows([]); setMsg({ t: e.message, c: 'err' }); }
  }, [entity, id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { box.current?.focus(); }, []);

  const send = async (files) => {
    const list = [...(files || [])];
    if (!list.length) return;
    setBusy(true);
    let done = 0;
    const bad = [];
    for (const f of list) {
      setMsg({ t: `Uploading ${f.name}…`, c: '' });
      try { await api.upload('/attachments', f, { entity, id }); done += 1; } catch (e) { bad.push(`${f.name}: ${e.message}`); }
    }
    await load();
    setBusy(false);
    if (bad.length) setMsg({ t: (done ? `${done} uploaded. ` : '') + bad.join('  ·  '), c: 'err' });
    else setMsg({ t: done > 1 ? `${done} Documents Upload Successfully....` : 'Document Upload Successfully....', c: 'ok' });
  };

  const open = async (r) => {
    // the tab is opened now (a click), and filled when the file has come
    const tab = window.open('', '_blank');
    try {
      const b = await api.blob(`/attachments/${r.id}/file`);
      const url = URL.createObjectURL(b);
      if (/^(application\/pdf|image\/)/.test(r.mime) && tab) { tab.location.href = url; }
      else {
        if (tab) tab.close();
        const a = document.createElement('a');
        a.href = url; a.download = r.fileName; document.body.appendChild(a); a.click(); a.remove();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      if (tab) tab.close();
      setMsg({ t: e.status === 404 ? 'File Does Not Exist' : e.message, c: 'err' });
    }
  };

  const remove = async (r) => {
    if (!window.confirm('Are You Sure Want To Delete Remove?')) return;
    setBusy(true);
    try { await api.del(`/attachments/${r.id}`); setMsg({ t: 'Document Delete Successfully....', c: 'ok' }); await load(); }
    catch (e) { setMsg({ t: e.status === 403 ? 'Please Take Permission. ' + e.message : e.message, c: 'err' }); }
    setBusy(false);
  };

  // the window's keys, wherever the focus is (after a file picker or a confirm it may be outside the window); the
  // screen behind does not see them while the window is open
  const keyRef = useRef(null);
  keyRef.current = (e) => {
    const k = e.key;
    if ((e.ctrlKey || e.metaKey) && (k === 's' || k === 'S')) { e.preventDefault(); if (!busy) pick.current?.click(); return true; }
    if (k === 'Escape') { e.preventDefault(); onClose(); return true; }
    const n = rows?.length || 0;
    if (!n) return true;
    if (k === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(n - 1, s + 1)); }
    else if (k === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    else if (k === 'Enter' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); open(rows[Math.min(sel, n - 1)]); }
    else if (k === 'Delete') { e.preventDefault(); if (!busy) remove(rows[Math.min(sel, n - 1)]); }
    return true;
  };
  useEffect(() => {
    const h = (e) => { if (keyRef.current(e)) e.stopPropagation(); };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, []);

  return (
    <div className="ud-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <style>{CSS}</style>
      <div ref={box} tabIndex={-1} className={'ud' + (drop ? ' ud-drop' : '')} role="dialog" aria-modal="true" aria-label="Upload Document"
        onDragOver={(e) => { e.preventDefault(); setDrop(true); }} onDragLeave={() => setDrop(false)}
        onDrop={(e) => { e.preventDefault(); setDrop(false); if (!busy) send(e.dataTransfer.files); }}>
        <div className="ud-h"><b>Upload Document</b><span>{title}</span></div>
        <div className="ud-b" data-noresize="1">
          {rows === null ? <div className="ud-e">Loading…</div> : rows.length === 0 ? (
            <div className="ud-e">No documents yet. Press <b>Upload</b> (Ctrl+S) or drop files here.</div>
          ) : (
            <table>
              <thead><tr><th>#</th><th>File Name</th><th>Uploaded By</th><th>Date</th><th className="r">Size</th><th>Open</th><th>Remove</th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id} className={i === sel ? 'on' : ''} onMouseEnter={() => setSel(i)}>
                    <td>{i + 1}</td>
                    <td className="nm" title={r.note || ''}>{r.fileName}</td>
                    <td>{r.uploadedBy || ''}</td>
                    <td>{when(r.createdAt)}</td>
                    <td className="r">{kb(r.size)}</td>
                    <td><button type="button" className="lk" onClick={() => open(r)}>Open</button></td>
                    <td><button type="button" className="lk no" disabled={busy} onClick={() => remove(r)}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="ud-f">
          <span className={'msg ' + msg.c} role="status">{msg.t || 'PDF, pictures, Excel, Word, CSV or text · up to 15 MB each'}</span>
          <input ref={pick} type="file" multiple accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files; send(f); e.target.value = ''; }} />
          <button type="button" className="btn pr" disabled={busy} onClick={() => pick.current?.click()}>Upload <kbd>Ctrl+S</kbd></button>
          <button type="button" className="btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
