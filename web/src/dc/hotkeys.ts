/**
 * The old main window's keyboard shortcuts (FrmMain's menu buttons, read from AccountApp.exe), each to the menu entry
 * of the same caption: F8 Sale Bill, F6 Bank Receipt, Ctrl+M Party Master, Alt+F1 Trail Balance … An entry opens a new
 * one (as the old menu did), a report its screen. Alt+M / T / R / Y / O open the old menus.
 *
 * The screen in front comes first: on an entry screen the keys it uses itself (F2 save, F3 number, Ctrl+L the party's
 * ledger, Ctrl+P print …, and any it names in data-own-keys) stay with it, and Ctrl+A / C / X / V / Z inside a text box stay text editing.
 */
export type HotTarget = { caption?: string; page?: 'Main' | 'ManageDesk'; menu?: string; act?: 'org' };

// key → what it opens; key written as [Ctrl+][Alt+][Shift+]KEY
export const OLD_HOTKEYS: Record<string, HotTarget> = {
  F12: { page: 'Main' }, F10: { page: 'ManageDesk' },
  F2: { act: 'org' }, F3: { act: 'org' }, F4: { act: 'org' },
  'Ctrl+Shift+I': { caption: 'Stock Ledger Item Wise' },
  'Ctrl+M': { caption: 'Party Master' }, 'Ctrl+A': { caption: 'Broker Master' }, 'Ctrl+Shift+M': { caption: 'Party Group Master' }, 'Ctrl+I': { caption: 'Item Master' },
  'Ctrl+F4': { caption: 'Sales Order Entry' }, 'Ctrl+F5': { caption: 'Purchase Order Entry' },
  F9: { caption: 'Purchase Bill' }, 'Ctrl+Shift+F9': { caption: 'Purchase Return Bill' }, 'Shift+F9': { caption: 'General Purchase' },
  F8: { caption: 'Sale Bill' }, 'Ctrl+Shift+F8': { caption: 'Sale Return Bill' }, 'Shift+F8': { caption: 'General Sale' }, 'Ctrl+F8': { caption: 'Dispatch Schedule (Trading)' },
  F6: { caption: 'Bank Receipt' }, F7: { caption: 'Bank Payment' }, 'Shift+F6': { caption: 'Cash Receipt' }, 'Shift+F7': { caption: 'Cash Payment' },
  'Ctrl+D': { caption: 'Debit Note' }, 'Ctrl+E': { caption: 'Credit Note' }, 'Ctrl+J': { caption: 'Journal Voucher' },
  'Alt+F1': { caption: 'Trail Balance' }, 'Alt+F2': { caption: 'Profit & Loss' }, 'Alt+F3': { caption: 'Balance Sheet' },
  'Ctrl+L': { caption: 'Ledger' }, 'Ctrl+O': { caption: 'Outstanding' }, 'Ctrl+B': { caption: 'OutStanding Bill Wise' }, 'Ctrl+R': { caption: 'Bank Reconsilation' },
  'Alt+F': { act: 'org' }, 'Alt+M': { menu: 'mast' }, 'Alt+T': { menu: 'tx' }, 'Alt+R': { menu: 'rep' }, 'Alt+Y': { menu: 'inv' }, 'Alt+O': { menu: 'tools' }
};

/** keys an entry screen uses itself (old form-level keys): left to it */
const ENTRY_OWN = new Set(['F2', 'F3', 'F4', 'F5', 'F11', 'Ctrl+L', 'Ctrl+P', 'Ctrl+F', 'Ctrl+S']);
/** text editing inside a box */
const TEXT_EDIT = new Set(['Ctrl+A', 'Ctrl+C', 'Ctrl+X', 'Ctrl+V', 'Ctrl+Z', 'Ctrl+Y']);

export function keyName(e: KeyboardEvent) {
  let k = e.key;
  if (/^Key[A-Z]$/.test(e.code)) k = e.code.slice(3); // Alt+M on a Mac types "µ"
  else if (k.length === 1) k = k.toUpperCase();
  return (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + k;
}

/** what this key opens here and now, or null (not a shortcut, or the screen / text box keeps it) */
export function hotTarget(e: KeyboardEvent): HotTarget | null {
  if (e.defaultPrevented || e.repeat) return null;
  const k = keyName(e);
  const t = OLD_HOTKEYS[k];
  if (!t) return null;
  const el = document.activeElement as HTMLElement | null;
  const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
  if (typing && TEXT_EDIT.has(k)) return null;
  // an open window (a lookup, a dialog) keeps the keyboard
  if (document.querySelector('.lkp, .dfp, [role="dialog"], .ov')) return null;
  const entry = document.querySelector('[data-entry]');
  if (entry && ENTRY_OWN.has(k)) return null;
  // a screen with keys of its own (the order form's F7 / F8 / F9) names them on its entry element
  if (entry && (entry.getAttribute('data-own-keys') || '').split(' ').includes(k)) return null;
  return t;
}
