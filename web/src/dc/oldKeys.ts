/**
 * The shortcuts every old entry form had in its FrmMain_KeyDown (FrmOrderGst, FrmPlySaleBill, FrmPlyPurchaseBill,
 * FrmDispatchSchedule, FrmJounralVoucher — read from AccountApp.exe):
 *   F2, Ctrl+S, Alt+S  save          Alt+D  delete          Alt+C  cancel (a new, empty entry)
 *   Ctrl+L             the ledger of the party (from the year's start to its end, as OpenCommonLedger)
 *   Ctrl+P             print / preview (the order's Preview button)
 * A screen passes what it can do; a key whose action the screen has not is left alone. Returns true when taken.
 * Esc, Enter, F3 and the screen's own keys stay with the screen.
 */
export type OldKeyActions = {
  save?: () => unknown;
  remove?: () => unknown;
  cancel?: () => unknown;
  print?: () => unknown;
  /** the account whose ledger Ctrl+L opens (the party on the screen, or the row in focus) */
  ledgerOf?: () => number | string | null | undefined;
  /** opens a page of the app (the screen's own navigation) */
  go?: (page: string) => void;
  /** the theme suffix of page names ('' or 'Light') */
  sfx?: string;
};

export function oldEntryKeys(e: KeyboardEvent, a: OldKeyActions): boolean {
  if (e.defaultPrevented) return false;
  const k = String(e.key || '').toLowerCase();
  const run = (f?: () => unknown) => {
    if (!f) return false;
    e.preventDefault();
    void f();
    return true;
  };
  if (e.key === 'F2' && !e.altKey && !e.ctrlKey && !e.metaKey) return run(a.save);
  if (e.altKey && !e.ctrlKey && !e.metaKey) {
    // e.code: on a Mac, Alt+S types "ß"
    const c = e.code === 'KeyS' ? 's' : e.code === 'KeyD' ? 'd' : e.code === 'KeyC' ? 'c' : k;
    if (c === 's') return run(a.save);
    if (c === 'd') return run(a.remove);
    if (c === 'c') return run(a.cancel);
    return false;
  }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
    if (k === 's') return run(a.save);
    if (k === 'p') return run(a.print);
    if (k === 'l' && a.ledgerOf && a.go) {
      const id = a.ledgerOf();
      if (!id) return false;
      e.preventDefault();
      try { window.localStorage.setItem('yf-ledger', JSON.stringify({ id: Number(id) })); } catch { /* the ledger opens on its own choice */ }
      a.go('Ledger' + (a.sfx ?? '') + '.dc.html');
      return true;
    }
  }
  return false;
}
