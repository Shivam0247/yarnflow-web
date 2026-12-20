/* eslint-disable */
// Masters — converted 1:1 from the YarnFlow design (Masters.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme, DcLink } from '@/dc/runtime';
import Assistant from '@/components/Assistant/Assistant';
import Sidebar from '@/components/Sidebar/Sidebar';

import CSS from './Masters.css?raw';

/* ----- screen logic (same as the design) ----- */
/**
 * Masters — the old software's master menu, group by group (FormMst, Type MASTER, shown in the menu):
 * Accounts Details, Item Details, Branch Details, Book Master, Inventory Master, Narration Master.
 * Each opens its own screen (Party, Item, Group, Transport) or its old form (MasterForm#…). Counts come from one query.
 * Masters are shared by every company of the group, as in the old software; books, openings and ratios are per company.
 */
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { q: '', n: null }; }
  api() { return typeof window !== 'undefined' && window.YF_API && window.YF_API.session ? window.YF_API : null; }
  componentDidMount() { this.load(); }
  async load() { const api = this.api(); if (!api) return; try { const n = await api.get('/masters-summary'); this.setState({ n }); } catch (e) { this.setState({ n: {}, err: api.message(e) }); } }
  renderVals() {
    const st = this.state; const theme = this.props.theme ?? 'dark';
    const sfx = theme === 'light' ? 'Light' : '';
    const P = (f) => f + sfx + '.dc.html'; const M = (k) => 'MasterForm' + sfx + '.dc.html#' + k;
    // [old menu caption, link, count key, preset list in the party master]
    const S = [
      ['Accounts Details', 'Parties, brokers, groups, places', [
        ['Party Master', P('AccountMaster'), 'party', 'All'], ['Delivery Party Master', P('AccountMaster'), 'delparty', 'Delivery parties'], ['Transport Master', P('TransporterMaster'), 'transport'],
        ['Group Master', P('GroupMaster'), 'groups'], ['Broker Master', M('brokers'), 'brokers'], ['Party Group Master', M('party-groups'), 'party-groups'], ['Collection Person Master', M('collectors'), 'collectors'],
        ['TDS/TCS Master', M('tds'), 'tds'], ['Block Party', M('block'), 'block'], ['Party Opening Master', M('opening'), 'opening'], ['Vehical Master', M('vehicles'), 'vehicles'],
        ['Area Master', M('areas'), 'areas'], ['City Master', M('cities'), 'cities'], ['State Master', M('states'), 'states'], ['Country Master', M('countries'), 'countries'],
        ['Item Opening Master', M('item-opening'), null], ['Sales Person Master', M('salesmen'), 'salesmen'], ['Proprietor / Partner Ration Master', M('partner-ratio'), 'partner-ratio'],
        ['Company Godown', M('company-godowns'), 'company-godowns']]],
      ['Items Details', 'What you buy and sell', [
        ['Item Master', P('YarnMaster'), 'items'], ['Item Group Master', M('item-groups'), 'item-groups'], ['Item Main Group Master', M('item-main-groups'), 'item-main-groups'],
        ['HSN Master', M('tax-slabs'), 'tax-slabs'], ['Unit Master', M('units'), 'units'], ['Design Master', M('designs'), 'designs'], ['Godown Master', M('godowns'), 'godowns'], ['Brand Master', M('brands'), 'brands']]],
      ['Branch Details', 'Branches and cost centers', [['Branch Master', M('branches'), 'branches'], ['Cost Center Master', M('cost-centers'), 'cost-centers']]],
      ['Book Master', 'Books and voucher series of this company', [['Book Master', M('books'), 'books']]],
      ['Inventory  Master', 'Lots and quality', [
        ['Merge Master', M('merges'), 'merges'], ['Lot Master', M('lots'), 'lots'], ['Twist Master', M('twists'), 'twists'], ['Grade Master', M('grades'), 'grades']]],
      ['Narration Master', 'Ready narrations for entries', [['Narration Master', M('narrations'), 'narrations']]],
      // opened from inside other forms in the old software, not from its menu
      ['Inside other forms', 'Opened from a button on another form in the old software', [
        ['Item+Brand+Grade Wise Rate (Sales Order Entry)', M('item-rates'), 'item-rates'], ['Bank Master (party bank in Bank Receipt)', M('bank-names'), 'bank-names']]]
    ];
    const n = st.n; const q = st.q.trim().toLowerCase();
    let total = 0;
    const secs = S.map(([t, d, items]) => { total += items.length;
      const list = items.filter((i) => !q || i[0].toLowerCase().indexOf(q) >= 0 || t.toLowerCase().indexOf(q) >= 0).map((i) => ({
        n: i[0], h: i[1], k: '', c: !n ? '…' : i[2] && n[i[2]] !== undefined ? Number(n[i[2]]).toLocaleString('en-IN') : '—',
        on: () => { if (i[3]) try { window.localStorage.setItem('yf-acc-type', i[3]); } catch (e) {} } }));
      return { t, d, items: list }; }).filter((s) => s.items.length > 0);
    return {
      theme, secs, total, q: st.q, empty: secs.length === 0,
      onQ: (e) => this.setState({ q: e.target.value }),
      newParty: P('AccountMaster'), importGo: () => { try { const a = document.createElement('a'); a.href = P('AccountMaster'); a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove(); } catch (e) {} },
      lk: { acc: P('AccountMaster'), yarn: P('YarnMaster'), trn: P('TransporterMaster'), stock: M('lots'), brk: M('brokers') }
    };
  }
}

/* ----- view ----- */
class MastersView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        <style>{CSS}</style>
      <div className={`app ${v.theme ?? ""}`}>
        <div className="sbw">
          <Sidebar active="mast" />
        </div>
        <div className="main">
          <header className="hdr">
            <div className="bc">
              <span>
                Masters
              </span>
              <span className="muted" style={{"fontSize":"14px"}}>
                {v.total}{" masters"}
              </span>
            </div>
            <input className="inp" type="search" placeholder="Find a master… e.g. broker, HSN, lot" aria-label="Find a master" onChange={v.onQ} style={{"width":"300px"}} />
            {' '}
            <button className="btn" type="button" onClick={v.importGo}>
              Import from Excel / Tally
            </button>
            {' '}
            <DcLink className="btn pr" href={v.newParty}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M5 12h14" />
                <path d="M12 5v14" />
              </svg>
              New party
            </DcLink>
          </header>
          <div className="wrap">
            <div className="recent">
              <span className="muted" style={{"fontSize":"13px"}}>
                Most used
              </span>
              {' '}
              <DcLink className="chip" href={v.lk?.acc}>
                {"Party master "}
                <span className="muted">
                  Ctrl M
                </span>
              </DcLink>
              {' '}
              <DcLink className="chip" href={v.lk?.yarn}>
                {"Yarn items "}
                <span className="muted">
                  Ctrl I
                </span>
              </DcLink>
              {' '}
              <DcLink className="chip" href={v.lk?.brk}>
                {"Brokers "}
                <span className="muted">
                  Ctrl A
                </span>
              </DcLink>
              {' '}
              <DcLink className="chip" href={v.lk?.trn}>
                Transporters
              </DcLink>
              {' '}
              <DcLink className="chip" href={v.lk?.stock}>
                Lot Master
              </DcLink>
            </div>
            <div className="grid">
              {(v.secs || []).map((s, $index) => (
                <Fragment key={$index}>
                  <section className="sec">
                    <div className="sh">
                      <span className="ico">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <rect width="7" height="7" x="3" y="3" rx="1" />
                          <rect width="7" height="7" x="14" y="3" rx="1" />
                          <rect width="7" height="7" x="14" y="14" rx="1" />
                          <rect width="7" height="7" x="3" y="14" rx="1" />
                        </svg>
                      </span>
                      <h2>
                        {s?.t}
                      </h2>
                      <span className="muted" style={{"fontSize":"13px"}}>
                        {s?.d}
                      </span>
                    </div>
                    {(s?.items || []).map((x, $index) => (
                      <Fragment key={$index}>
                        <DcLink className="row" href={x?.h} onClick={x?.on}>
                          <span className="n">
                            {x?.n}
                          </span>
                          {x?.k ? (
                            <>
                              <span className="badge">
                                {x?.k}
                              </span>
                            </>
                          ) : null}
                          <span className="c">
                            {x?.c}
                          </span>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                            <path d="m9 18 6-6-6-6" />
                          </svg>
                        </DcLink>
                      </Fragment>
                    ))}
                  </section>
                </Fragment>
              ))}
            </div>
            {v.empty ? (
              <>
                <div className="muted" style={{"padding":"40px","textAlign":"center"}}>
                  No master matches “{v.q}”.
                </div>
              </>
            ) : null}
          </div>
        </div>
        <div className="aiw">
          <Assistant page="mast" />
        </div>
      </div>
      </>
    );
  }
}

export default function Masters(props) {
  const theme = useTheme();
  return <MastersView {...props} theme={theme} />;
}
