import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { loading } from '@/dc/api';

/**
 * Thin progress bar along the top of the window while data is loading (any server request of a screen) or a
 * screen's code is opening. Shows only after 150 ms, so quick answers do not flicker; creeps towards the end while
 * waiting, then fills and fades out.
 */
export function LoadingBar({ force = false }: { force?: boolean }) {
  const n = useSyncExternalStore(loading.subscribe, loading.get);
  const busy = force || n > 0;
  const [pct, setPct] = useState(0);
  const [shown, setShown] = useState(false);
  const t = useRef<{ show?: number; tick?: number; hide?: number }>({});
  useEffect(() => {
    const T = t.current;
    if (busy) {
      window.clearTimeout(T.hide);
      if (!shown && T.show === undefined) T.show = window.setTimeout(() => { T.show = undefined; setShown(true); setPct(12); }, 150);
      window.clearInterval(T.tick);
      // creep: big steps first, ever smaller ones, never past 92 %
      T.tick = window.setInterval(() => setPct((p) => (p <= 0 ? p : Math.min(92, p + Math.max(0.4, (92 - p) * 0.06)))), 250);
    } else {
      window.clearTimeout(T.show); T.show = undefined; window.clearInterval(T.tick);
      if (shown) { setPct(100); T.hide = window.setTimeout(() => { setShown(false); setPct(0); }, 320); }
    }
    return undefined;
  }, [busy, shown]);
  useEffect(() => () => { const T = t.current; window.clearTimeout(T.show); window.clearTimeout(T.hide); window.clearInterval(T.tick); }, []);
  return (
    <div className="yf-lbar" role="progressbar" aria-label="Loading" aria-hidden={!shown} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} style={{ opacity: shown && pct < 100 ? 1 : 0 }}>
      <div className="yf-lbar-fill" style={{ transform: `scaleX(${pct / 100})` }} />
    </div>
  );
}
