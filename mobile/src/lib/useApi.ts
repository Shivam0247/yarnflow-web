/**
 * Load from the ERP: data + loading + error + reload (pull to refresh), refreshed quietly when the screen comes back
 * into view, so figures are never stale after approving, ordering or paying.
 * The result is kept with the path it belongs to: a new path (another filter, another firm) shows loading at once
 * instead of the previous path's figures.
 */
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, get } from './api';

type Result<T> = { path: string; data: T | null; error: ApiError | null };
const asError = (e: unknown) => (e instanceof ApiError ? e : new ApiError(0, String((e as Error)?.message ?? e)));

export function useApi<T>(path: string | null, opts: { refocus?: boolean } = {}) {
  const [res, setRes] = useState<Result<T> | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);

  /** fetch `path`; only the latest request may write its result */
  const fetchInto = useCallback(async (p: string) => {
    const my = ++seq.current;
    try {
      const data = await get<T>(p);
      if (my === seq.current) setRes({ path: p, data, error: null });
    } catch (e) {
      // a failed refresh keeps the figures already on screen
      if (my === seq.current) setRes((prev) => ({ path: p, data: prev?.path === p ? prev.data : null, error: asError(e) }));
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

  const current = res && res.path === path ? res : null;
  const setData = useCallback((d: T) => { if (path) setRes({ path, data: d, error: null }); }, [path]);
  return {
    data: current?.data ?? null,
    error: current?.error ?? null,
    loading: !!path && !current,
    refreshing,
    reload,
    setData
  };
}
