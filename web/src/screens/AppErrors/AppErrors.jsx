/* eslint-disable */
// AppErrors — Tools › App errors: what went wrong in the Customer and Sales apps on customers' and staff phones (a
// crash, a screen that failed to draw), as the apps reported it, with app version, phone, screen and how often.
import { Fragment } from 'react';
import { DCLogic, useTheme } from '@/dc/runtime';
import Sidebar from '@/components/Sidebar/Sidebar';

import CSS from './AppErrors.css?raw';

const when = (t) => { if (!t) return ''; const d = new Date(t); return d.toLocaleString('en-IN', { day: '2-digit', month: '2-digit', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }); };

class AppErrors extends DCLogic {
  constructor(p) { super(p); this.state = { app: '', days: '7', data: null, open: null, err: null }; }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  componentDidMount() { this.load(); }
  async load(o = {}) {
    const api = this.api(); if (!api) return; const st = { ...this.state, ...o };
    try { const data = await api.get('/app-errors', { app: st.app || undefined, days: st.days }); this.setState({ ...o, data, err: null }); }
    catch (e) { this.setState({ ...o, err: api.message(e) }); }
  }
  render() {
    const st = this.state; const d = st.data; const theme = this.props.theme ?? 'dark';
    return (
      <>
        <style>{CSS}</style>
        <div className={`app ${theme}`}>
          <div className="sbw"><Sidebar active="aerr" /></div>
          <div className="main">
            <header className="hdr">
              <div className="bc"><span className="m">Tools</span><span className="m">/</span><span>App errors</span></div>
              <button className="btn" type="button" onClick={() => this.load()}>Refresh</button>
            </header>
            <div className="fbar">
              <select className="inp" aria-label="App" value={st.app} onChange={(e) => this.load({ app: e.target.value })}>
                <option value="">Both apps</option><option value="customer">Customer app</option><option value="sales">Sales app</option>
              </select>
              <select className="inp" aria-label="Period" value={st.days} onChange={(e) => this.load({ days: e.target.value })}>
                {['1', '7', '30', '90'].map((x) => <option key={x} value={x}>Last {x} {x === '1' ? 'day' : 'days'}</option>)}
              </select>
              <div style={{ flex: 1 }} />
              <span className="muted">{d ? d.rows.length + ' errors · ' + d.total + ' times' : ''}</span>
            </div>
            {st.err ? <div className="fbar" style={{ color: '#DC2626' }}>{st.err}</div> : null}
            <div className="tw">
              <table>
                <thead><tr><th>Last seen</th><th>App</th><th>Error</th><th className="r">Times</th><th>Screen</th><th>Version</th><th>Phone</th><th>Who</th></tr></thead>
                <tbody>
                  {(d ? d.rows : []).map((r) => (
                    <Fragment key={r.id}>
                      <tr onClick={() => this.setState({ open: st.open === r.id ? null : r.id })} style={{ cursor: 'pointer' }}>
                        <td className="t2">{when(r.lastAt)}</td>
                        <td><span className="tag">{r.app === 'sales' ? 'Sales' : 'Customer'}</span>{r.fatal ? <span className="tag" style={{ marginLeft: 6, color: '#DC2626' }}>crash</span> : null}</td>
                        <td className="wrap"><div className="ae-msg">{r.message}</div></td>
                        <td className="r">{r.times}</td>
                        <td className="t2">{r.screen || '—'}</td>
                        <td className="t2">{r.version || '—'}</td>
                        <td className="t2">{r.platform || '—'}</td>
                        <td className="t2">{r.who || '—'}</td>
                      </tr>
                      {st.open === r.id ? <tr><td colSpan={8} className="wrap"><div className="muted" style={{ fontSize: 12, marginTop: 6 }}>First seen {when(r.at)} · {r.device || ''}</div><div className="ae-stack">{r.stack || 'No stack trace'}</div></td></tr> : null}
                    </Fragment>
                  ))}
                  {d && !d.rows.length ? <tr><td colSpan={8} className="muted" style={{ textAlign: 'center', height: 80 }}>No app errors in this period.</td></tr> : null}
                </tbody>
              </table>
            </div>
            <div className="foot"><span className="muted">Click an error for its details. The same error on the same day is one row with a count.</span></div>
          </div>
        </div>
      </>
    );
  }
}

export default function AppErrorsScreen(props) {
  const theme = useTheme();
  return <AppErrors {...props} theme={theme} />;
}
