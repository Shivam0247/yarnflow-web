/**
 * Sales app · Today's rates (admin / accountant): customers see rates — and can book — only once the day's list is
 * published. Start from the last list or from the latest saudas, change what moved, choose until when it holds, and
 * publish; the customers get a notification. The same list as the ERP's Daily Rate List.
 */
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { ApiError, post, put } from '@/lib/api';
import { dm, hm } from '@/lib/format';
import { useApi } from '@/lib/useApi';
import { useTheme, weight } from '@/theme';
import { Bar, Box, Chg } from '@/ui/d';
import { Icon } from '@/ui/Icon';
import { Button, SearchBox, Txt } from '@/ui/kit';
import { BackHeader, ErrorView, Loading, Notice, Page } from '@/ui/layout';
import { t } from '@/lib/i18n';

type Line = { key: string; itemId: number; itemName: string; brandId: number | null; brandName: string | null; grade: string | null; rate: number; prevRate: number | null; change: number | null };
type Draft = { date: string; status: 'EMPTY' | 'DRAFT' | 'PUBLISHED'; publishedAt: string | null; validTill: string | null; prevDate: string | null;
  live: { date: string | null; open: boolean; validTill: string | null; count: number }; canPublish: boolean; rows: Line[]; unrated: number;
  /** the rates are VND (pay in 1 day); Dhara (15 days) = rate + this */ dharaExtra?: number; terms?: { vndDays: number; dharaDays: number } };
/** Dhara is usually ₹1 a kg more than VND, sometimes ₹1.50 */
const EXTRAS = [1, 1.5];

const TILL = [{ k: null, l: 'Until the next list' }, { k: '18:00', l: '6:00 PM' }, { k: '20:00', l: '8:00 PM' }] as const;
const r2s = (n: number) => n.toFixed(2);

export default function PublishRates() {
  const { c } = useTheme();
  const { data, error, loading, reload, setData } = useApi<Draft>('/sales-app/rates/today');
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [q, setQ] = useState('');
  const [till, setTill] = useState<string | null>(null);
  const [notify, setNotify] = useState(true);
  // the Dhara difference: the list's own (carried from the last list) unless changed here
  const [extraIn, setExtraIn] = useState<string | null>(null);
  const extra = extraIn !== null ? Number(extraIn) : data?.dharaExtra ?? 1;
  const extraBad = !(extra >= 0 && extra <= 20);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'red' | 'green'; text: string } | null>(null);

  const rows = useMemo(() => data?.rows ?? [], [data]);
  // the lines by brand, filtered by the search
  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    const m = new Map<string, Line[]>();
    for (const r of rows) {
      if (s && !`${r.itemName} ${r.brandName ?? ''} ${r.grade ?? ''}`.toLowerCase().includes(s)) continue;
      const k = r.brandName ?? t('Other');
      m.set(k, [...(m.get(k) ?? []), r]);
    }
    return [...m.entries()];
  }, [rows, q]);
  const changed = rows.filter((r) => edits[r.key] !== undefined && Number(edits[r.key]) !== r.rate);
  const bad = changed.some((r) => !(Number(edits[r.key]) > 0));

  const run = async (what: string, fn: () => Promise<Draft>) => {
    setBusy(what); setMsg(null);
    try { setData(await fn()); return true; } catch (e) { setMsg({ tone: 'red', text: e instanceof ApiError ? e.message : t('Could not save. Please try again.') }); return false; } finally { setBusy(null); }
  };
  const start = (from: 'last' | 'saudas') => run(from, () => post<Draft>('/sales-app/rates/today/prepare', { from }));
  const publish = async () => {
    // the changed rates first, then the list goes live
    if (changed.length && !(await run('save', () => put<Draft>('/sales-app/rates/today', { rows: changed.map((r) => ({ itemId: r.itemId, brandId: r.brandId, grade: r.grade, rate: Number(edits[r.key]) })) })))) return;
    setEdits({});
    if (await run('publish', () => post<Draft>('/sales-app/rates/today/publish', { validTill: till, notify, dharaExtra: Math.round(extra * 100) / 100 }))) {
      setExtraIn(null);
      setMsg({ tone: 'green', text: t('Published. Customers can see the rates and book now.') });
    }
  };

  const status = !data ? '' : data.status === 'PUBLISHED' ? t('Published at {time}', { time: hm(data.publishedAt ?? '') }) + (data.validTill ? ' · ' + t('till {time}', { time: hm(data.validTill) }) : '')
    : data.status === 'DRAFT' ? t('Not published yet · {n} rates ready', { n: rows.length }) : t('Not started');

  return (
    <Page header={<BackHeader title={t('Today\'s rates')} subtitle={data ? `${dm(data.date)} · ${status}` : undefined} />}
      footer={data?.canPublish && rows.length ? (
        <Bar gap={10}>
          {/* the bar lays its children in a row: the choices stack in one column */}
          <View style={{ flex: 1, minWidth: 0, gap: 10 }}>
          {/* Dhara (15 days) = each rate + this */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <Txt size={13} w={600} style={{ marginRight: 2 }}>{t('Dhara')} +₹</Txt>
            {EXTRAS.map((x) => {
              const on = extraIn === null ? Math.abs(extra - x) < 0.001 : Number(extraIn) === x;
              return (
                <Pressable key={x} onPress={() => setExtraIn(String(x))} accessibilityRole="radio" accessibilityState={{ checked: on }}
                  style={{ height: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: 'center', borderWidth: 1, borderColor: on ? c.t1 : c.bd, backgroundColor: on ? c.t1 : 'transparent' }}>
                  <Txt size={12} w={600} num style={{ color: on ? c.bg : c.t2 }}>{x.toFixed(2)}</Txt>
                </Pressable>
              );
            })}
            <TextInput value={extraIn ?? (EXTRAS.some((x) => Math.abs(extra - x) < 0.001) ? '' : extra.toFixed(2))} onChangeText={(v) => setExtraIn(v.replace(/[^0-9.]/g, '') || null)}
              placeholder={t('Other')} placeholderTextColor={c.t3} keyboardType="decimal-pad" inputMode="decimal" accessibilityLabel={t('Dhara difference per kg')}
              style={{ width: 72, height: 32, borderRadius: 16, borderWidth: 1, borderColor: extraBad ? c.hot : c.bd, paddingHorizontal: 12, fontSize: 13, color: c.t1, fontFamily: weight(500), outlineStyle: 'none' } as object} />
          </View>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            {TILL.map((o) => {
              const on = till === o.k;
              return (
                <Pressable key={o.l} onPress={() => setTill(o.k)} accessibilityRole="radio" accessibilityState={{ checked: on }}
                  style={{ height: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: 'center', borderWidth: 1, borderColor: on ? c.t1 : c.bd, backgroundColor: on ? c.t1 : 'transparent' }}>
                  <Txt size={12} w={600} style={{ color: on ? c.bg : c.t2 }}>{t(o.l)}</Txt>
                </Pressable>
              );
            })}
          </View>
          <Pressable onPress={() => setNotify(!notify)} accessibilityRole="checkbox" accessibilityState={{ checked: notify }} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: notify ? c.t1 : c.bd2, backgroundColor: notify ? c.t1 : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              {notify ? <Icon name="check" size={14} color={c.bg} stroke={2.5} /> : null}
            </View>
            <Txt size={13} color="t2">{t('Tell customers on the app')}</Txt>
          </Pressable>
          <Button large primary title={data.status === 'PUBLISHED' && !changed.length ? t('Publish again') : changed.length ? t('Save {n} changes and publish', { n: changed.length }) : t('Publish {n} rates', { n: rows.length })}
            loading={busy === 'save' || busy === 'publish'} disabled={!!busy || bad || extraBad} onPress={() => void publish()} />
          </View>
        </Bar>
      ) : undefined}>
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : data ? (
        <>
          {!data.canPublish ? <Notice tone="grey" icon="info" text={t('Only an admin or accountant can publish the rates.')} /> : null}
          {data.live.date !== data.date || !data.live.open ? (
            <Notice tone="orange" icon="alert" text={data.live.date ? t('Customers cannot book now: the last rates ({date}) have ended.', { date: dm(data.live.date) }) : t('Customers cannot book now: no rates have been published yet.')} />
          ) : null}
          {msg ? <Notice tone={msg.tone} icon={msg.tone === 'green' ? 'check' : 'alert'} text={msg.text} /> : null}

          {!rows.length && data.canPublish ? (
            <View style={{ gap: 10 }}>
              <Txt size={15} w={600}>{t('Start today\'s list')}</Txt>
              {data.prevDate ? (
                <Box onPress={busy ? undefined : () => void start('last')} gap={4}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Icon name="refresh" size={20} />
                    <View style={{ flex: 1 }}><Txt w={600}>{t('Same as the last list')}</Txt><Txt size={12} color="t3">{t('Rates of {date}; change what moved', { date: dm(data.prevDate) })}</Txt></View>
                    {busy === 'last' ? <Txt size={12} color="t3">…</Txt> : <Icon name="right" size={18} />}
                  </View>
                </Box>
              ) : null}
              <Box onPress={busy ? undefined : () => void start('saudas')} gap={4}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Icon name="yarn" size={20} />
                  <View style={{ flex: 1 }}><Txt w={600}>{t('From the latest saudas')}</Txt><Txt size={12} color="t3">{t('Each yarn and grade at its last sauda\'s VND rate (30 days)')}</Txt></View>
                  {busy === 'saudas' ? <Txt size={12} color="t3">…</Txt> : <Icon name="right" size={18} />}
                </View>
              </Box>
            </View>
          ) : null}

          {rows.length ? (
            <>
              <SearchBox value={q} onChangeText={setQ} placeholder={t('Search denier, brand or grade')} />
              <Txt size={12} lh={17} color="t3">{t('These are VND rates (pay in {a} day). Dhara ({b} days) is each rate + ₹ {x}.', { a: data.terms?.vndDays ?? 1, b: data.terms?.dharaDays ?? 15, x: (extraBad ? data.dharaExtra ?? 1 : extra).toFixed(2) })}</Txt>
              {groups.map(([brand, list]) => (
                <View key={brand} style={{ gap: 2 }}>
                  <Txt size={11} w={600} color="t3" style={{ letterSpacing: 0.4, textTransform: 'uppercase' }}>{brand} · {list.length}</Txt>
                  {list.map((r) => {
                    const v = edits[r.key] ?? r2s(r.rate);
                    const moved = edits[r.key] !== undefined && Number(edits[r.key]) !== r.rate;
                    return (
                      <View key={r.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54, borderBottomWidth: 1, borderBottomColor: c.bd }}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Txt w={600} numberOfLines={1}>{r.itemName}</Txt>
                          <Txt size={12} color="t3" numberOfLines={1}>
                            {r.grade ?? t('All grades')}{r.prevRate !== null ? ` · ${t('was {rate}', { rate: r2s(r.prevRate) })}` : ''}{' '}<Chg v={r.change} />
                          </Txt>
                        </View>
                        <TextInput value={v} editable={data.canPublish} onChangeText={(x) => setEdits({ ...edits, [r.key]: x.replace(/[^\d.]/g, '') })}
                          keyboardType="decimal-pad" inputMode="decimal" selectTextOnFocus accessibilityLabel={t('Rate of {name}', { name: `${r.itemName} ${r.grade ?? ''}` })}
                          style={{ width: 96, height: 40, borderRadius: 10, borderWidth: 1, borderColor: moved ? c.t1 : c.bd, backgroundColor: moved ? c.s1 : c.bg,
                            textAlign: 'right', paddingHorizontal: 10, fontSize: 16, color: c.t1, fontFamily: weight(600), fontVariant: ['tabular-nums'] } as object} />
                      </View>
                    );
                  })}
                </View>
              ))}
              {data.unrated ? <Txt size={12} color="t3" center>{t('{n} other yarns have no rate today (add them in the ERP if needed).', { n: data.unrated })}</Txt> : null}
            </>
          ) : null}
          {!data.canPublish && !rows.length ? <Txt color="t3" center>{t('Today\'s list has not been started.')}</Txt> : null}
        </>
      ) : null}
      {!data && !loading && !error ? <Button title={t('Back')} onPress={() => router.back()} /> : null}
    </Page>
  );
}
