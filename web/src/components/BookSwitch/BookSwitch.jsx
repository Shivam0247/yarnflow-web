/* eslint-disable */
// BookSwitch — converted 1:1 from the YarnFlow design (BookSwitch.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme } from '@/dc/runtime';

import CSS from './BookSwitch.css?raw';

/* ----- screen logic (same as the design) ----- */
/**
 * The book a register shows, for a register type with more than one book (sale bills, purchase bills, receipts …).
 *  books : [{ id, name, n }] — the type's books, the most used first (n = entries this year)
 *  value : the book shown ('' = all books);  onPick(id)
 */
class Component extends DCLogic {
  renderVals() {
    const p = this.props; const books = Array.isArray(p.books) ? p.books : [];
    const nf = (n) => Number(n || 0).toLocaleString('en-IN');
    return {
      value: p.value == null ? '' : String(p.value),
      opts: books.map((b) => ({ v: String(b.id), l: b.name + (b.n ? '  ·  ' + nf(b.n) : '  ·  none this year') })).concat([{ v: '', l: 'All books' }]),
      pick: (e) => p.onPick && p.onPick(e.target.value)
    };
  }
}

/* ----- view ----- */
class BookSwitchView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        <style>{CSS}</style>
      <label className="bsw" title="The register shows the entries of this book">
        <span>
          Book
        </span>
        <select value={v.value} onChange={v.pick} aria-label="Book">
          {(v.opts || []).map((o, $index) => (
            <Fragment key={$index}>
              <option value={o?.v}>
                {o?.l}
              </option>
            </Fragment>
          ))}
        </select>
      </label>
      </>
    );
  }
}

export default function BookSwitch(props) {
  const theme = useTheme();
  return <BookSwitchView {...props} theme={theme} />;
}
