/**
 * Customer app · Saved yarns (Profile): the yarns this buyer saved, and the ones the firm books often (from its saudas),
 * each with today's rate — one tap to book (with the kg booked last time), the heart to save or remove.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, put, qs } from '@/lib/api';
import { denierParams, findDenier, useCatalog } from '@/lib/catalog';
import { initials, r2s } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { useSide } from '@/ui/frame';
import { useTheme } from '@/theme';
import { Hh } from '@/ui/cust';
import { ChoiceSheet, Hdr, IB, Lg } from '@/ui/d';
import { Icon } from '@/ui/Icon';
import { Button, Txt } from '@/ui/kit';
import { Empty, ErrorView, Loading, Notice, Page } from '@/ui/layout';
import type { Usual } from './(tabs)/home';
import type { Prefs } from './(tabs)/profile';
import { t, tYarn } from '@/lib/i18n';

type Saved = Prefs['savedYarns'][number];
const keyOf = (x: { itemId: number; brandId?: number | null }) => `${x.itemId}:${x.brandId ?? 0}`;

export default function Yarns() {
  const ins = useSafeAreaInsets();
  const side = useSide(16);
  const { c } = useTheme();
  const { account } = useSession();
  const cat = useCatalog();
  const { data, error, loading, reload } = useApi<{ prefs: Prefs }>(account ? `/portal/profile${qs({ accountId: account.id })}` : null);
  const usual = useApi<Usual[]>(account ? `/portal/usual-yarns${qs({ accountId: account.id })}` : null);
  const [list, setList] = useState<Saved[] | null>(null);
  const [add, setAdd] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const saved = list ?? data?.prefs.savedYarns ?? [];
  const isSaved = (x: { itemId: number; brandId?: number | null }) => saved.some((s) => keyOf(s) === keyOf(x));

  const save = async (next: Saved[]) => {
    if (!account) return;
    const before = saved;
    setList(next); setMsg(null);
    try { await put(`/portal/prefs${qs({ accountId: account.id })}`, { savedYarns: next }); }
    catch (e) { setList(before); setMsg(e instanceof ApiError ? e.message : t('Could not save. Please try again.')); }
  };
  const toggle = (x: Saved) => void save(isSaved(x) ? saved.filter((s) => keyOf(s) !== keyOf(x)) : [...saved, x]);

  const all = (cat.data?.companies ?? []).flatMap((co) => co.deniers.map((d) => ({ key: keyOf(d), itemId: d.itemId, brandId: d.brandId, label: `${co.name} ${d.name}`, sub: tYarn(d.type) })));
  const choices = all.filter((x) => !isSaved(x));
  // the firm's usual yarns not saved yet (one row per yarn and brand: the grade booked most)
  const often = (usual.data ?? []).filter((u, i, a) => !isSaved(u) && a.findIndex((v) => keyOf(v) === keyOf(u)) === i);

  const row = (x: { itemId: number; brandId?: number | null; grade: string | null; name?: string; brand?: string | null; lastQty?: number; lastRate?: number }, last: boolean) => {
    const hit = findDenier(cat.data, x.itemId, x.brandId ?? null);
    const g = hit ? (x.grade && hit.d.grades[x.grade] ? x.grade : Object.keys(hit.d.grades)[0]) : null;
    const cell = hit && g ? hit.d.grades[g] : null;
    const name = hit ? `${hit.co.name} ${hit.d.name}` : [x.brand, x.name].filter(Boolean).join(' ') || t('Not in today’s rates');
    const sub = hit ? [tYarn(hit.d.type), g].filter(Boolean).join(' · ') : t('This yarn has no rate today');
    const on = isSaved(x);
    return (
      <Pressable key={keyOf(x)} disabled={!hit} accessibilityRole="button" accessibilityLabel={`${name}, ${t('book')}`}
        onPress={() => hit && router.push({ pathname: '/customer/denier', params: { ...denierParams(hit.d, g), ...(x.lastQty ? { qty: String(x.lastQty) } : {}) } })}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.bd, opacity: pressed ? 0.7 : 1 })}>
        <Lg text={initials(hit?.co.name ?? x.brand ?? x.name ?? '?')} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt w={600} numberOfLines={1}>{name}</Txt>
          <Txt size={12} color="t3" numberOfLines={1}>{sub}{x.lastQty ? ` · ${t('last {kg} kg at {rate}', { kg: Math.round(x.lastQty).toLocaleString('en-IN'), rate: r2s(x.lastRate ?? 0) })}` : ''}</Txt>
        </View>
        {cell ? <Txt size={15} w={600} num>{r2s(cell.rate)}</Txt> : null}
        <Pressable hitSlop={10} accessibilityLabel={t(on ? 'Remove from saved yarns' : 'Save this yarn')}
          onPress={() => toggle({ itemId: x.itemId, brandId: hit?.d.brandId ?? x.brandId ?? null, grade: x.grade })}>
          <Icon name="heart" size={18} color={on ? c.red.fg : c.t3} />
        </Pressable>
      </Pressable>
    );
  };

  const busy = (loading && !data) || (cat.loading && !cat.data);
  return (
    <Page
      header={<Hdr><IB icon="left" label={t('Back')} onPress={() => router.back()} /><View style={{ flex: 1 }}><Txt size={17} w={600}>{t('Saved yarns')}</Txt><Txt size={12} color="t3">{t('Today\'s rate · tap to book')}</Txt></View></Hdr>}
      footer={<View style={{ paddingTop: 12, paddingHorizontal: side, paddingBottom: Math.max(28, ins.bottom + 12), borderTopWidth: 1, borderTopColor: c.bd }}><Button large primary icon="plus" title={t('Add a yarn')} disabled={!choices.length} onPress={() => setAdd(true)} /></View>}
      gap={16}>
      {msg ? <Notice tone="red" icon="alert" text={msg} /> : null}
      {busy ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : (
        <>
          {saved.length ? (
            <View>
              <Hh title="Saved" sub={`${saved.length}`} />
              {saved.map((s, i) => row(s, i === saved.length - 1))}
            </View>
          ) : !often.length ? <Empty icon="heart" title={t('No saved yarns yet')} text={t('Save the yarns you book often to see their rate here.')} /> : null}
          {often.length ? (
            <View>
              <Hh title="You book often" sub="from your saudas" />
              {often.map((u, i) => row(u, i === often.length - 1))}
            </View>
          ) : null}
        </>
      )}
      <ChoiceSheet visible={add} title="Add a yarn" items={choices} value={null} onClose={() => setAdd(false)}
        onPick={(k) => { const x = choices.find((y) => y.key === k); if (x) void save([...saved, { itemId: x.itemId, brandId: x.brandId, grade: null }]); }} />
    </Page>
  );
}
