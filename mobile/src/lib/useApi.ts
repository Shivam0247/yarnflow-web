/**
 * Load from the ERP: data + loading + error + reload (pull to refresh), refreshed quietly when the screen comes back
 * into view, so figures are never stale after approving, ordering or paying.
 * The result is kept with the path it belongs to: a new path (another filter, another firm) shows loading at once
 * instead of the previous path's figures.
 *
 * Weak network: the last answer of each path is kept on the phone (lib/offline). A screen shows it at once while the
 * fresh one loads, and keeps showing it (marked as saved figures, with their time) when the server cannot be reached.
 */
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, get } from './api';
import { markStale, netState, readCache, subscribeNet, writeCache } from './offline';

type Result<T> = { path: string; data: T | null; error: ApiError | null; /** when the data shown was fetched */ at?: number | null; /** it came from the phone (not this visit) */ saved?: boolean };
const asError = (e: unknown) => (e instanceof ApiError ? e : new ApiError(0, String((e as Error)?.message ?? e)));

export function useApi<T>(path: string | null, opts: { refocus?: boolean } = {}) {
  const [res, setRes] = useState<Result<T> | null>(null);
  const resRef = useRef(res);
  useEffect(() => { resRef.current = res; }, [res]);
  const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);

  /** fetch `path`; only the latest request may write its result */
  const fetchInto = useCallback(async (p: string) => {
    const my = ++seq.current;
    // what the phone kept from last time, shown at once while the fresh answer loads
    void readCache<T>(p).then((c) => {
      if (c && my === seq.current) setRes((prev) => (prev?.path === p && prev.data !== null && !prev.saved ? prev : { path: p, data: c.data, error: null, at: c.at, saved: true }));
    });
    try {
      const data = await get<T>(p);
      if (my === seq.current) setRes({ path: p, data, error: null, at: Date.now(), saved: false });
      void writeCache(p, data);
    } catch (e) {
      // a failed refresh keeps the figures already on screen (fresh or saved)
      if (my === seq.current) {
        const saved = await readCache<T>(p);
        setRes((prev) => (prev?.path === p && prev.data !== null ? { ...prev, error: asError(e) }
          : { path: p, data: saved?.data ?? null, error: asError(e), at: saved?.at ?? null, saved: !!saved }));
      }
    }
  }, []);

  useEffect(() => {
    if (path) void fetchInto(path);
  }, [path, fetchInto]);

  const first = useRef(true);
  useFocusEffect(useCallback(() => {
    if (first.current) { first.current = false; return; }
    if (path && opts.refocus !== false) void fetchInto(path);
  }, [path, fetchInto, opts.refocus]));

  const reload = useCallback(async () => {
    if (!path) return;
    setRefreshing(true);
    try { await fetchInto(path); } finally { setRefreshing(false); }
  }, [path, fetchInto]);

  // back online: a screen showing saved figures fetches fresh ones
  useEffect(() => subscribeNet(() => {
    const r = resRef.current;
    if (netState().online && path && r?.path === path && r.error?.offline) void fetchInto(path);
  }), [path, fetchInto]);

  const current = res && res.path === path ? res : null;
  // tell the offline bar while this screen shows saved figures only because the server could not be reached
  const savedAt = current?.data !== null && current?.data !== undefined && current.error?.offline ? current.at ?? null : null;
  const handle = useRef<number | null>(null);
  useEffect(() => {
    handle.current = markStale(handle.current, savedAt);
  }, [savedAt]);
  useEffect(() => () => { if (handle.current !== null) markStale(handle.current, null); }, []);
  const setData = useCallback((d: T) => { if (path) setRes({ path, data: d, error: null }); }, [path]);
  return {
    data: current?.data ?? null,
    // saved figures on screen: the screen shows them, not an error (the offline bar says they are old)
    error: current?.data !== null && current?.data !== undefined && current?.error?.offline ? null : current?.error ?? null,
    /** figures from the phone or an earlier fetch, shown because the server cannot be reached: when they are from */
    savedAt,
    loading: !!path && !current,
    refreshing,
    reload,
    setData
  };
}
