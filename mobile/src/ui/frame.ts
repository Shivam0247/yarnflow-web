/**
 * Screen sizes: phones use the full width; on a tablet (or a phone turned sideways) the content stays a readable
 * column in the middle — headers, lists, footers and the tab bar all line up on it.
 */
import { createContext, useContext } from 'react';
import { useWindowDimensions } from 'react-native';

/** the widest the content column gets */
export const MAX_W = 720;
/** a bottom sheet's widest */
export const SHEET_W = 560;

/** side padding that keeps the content in the middle column: the design's `base` on a phone, more on a wide screen */
export function useSide(base = 16) {
  const { width } = useWindowDimensions();
  return Math.max(base, Math.round((width - MAX_W) / 2) + base);
}

/** inside the tab screens: the tab bar under them already keeps clear of the phone's own buttons */
export const InTabs = createContext(false);
export const useInTabs = () => useContext(InTabs);

/** a bottom sheet's panel on a wide screen: not wider than SHEET_W, in the middle */
export const sheetPanel = { width: '100%', maxWidth: SHEET_W, alignSelf: 'center' } as const;
