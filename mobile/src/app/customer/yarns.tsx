/** Customer app · Saved yarns (Profile): the yarns this buyer books often, with today's rate, one tap to book */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ApiError, put, qs } from '@/lib/api';
import { findDenier, useCatalog } from '@/lib/catalog';
import { initials } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { useTheme } from '@/theme';
import { ChoiceSheet, Hdr, IB, Lg } from '@/ui/d';
import { Icon } from '@/ui/Icon';
import { Button, Txt } from '@/ui/kit';
import { Empty, ErrorView, Loading, Notice, Page } from '@/ui/layout';
import type { Prefs } from './(tabs)/profile';

export default function Yarns() {
  const { c } = useTheme();
  const { account } = useSession();
  const cat = useCatalog();
  const { data, error, loading, reload } = useApi<{ prefs: Prefs }>(account ? `/portal/profile${qs({ accountId: account.id })}` : null);
  const [list, setList] = useState<Prefs['savedYarns'] | null>(null);
  const [add, setAdd] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const saved = list ?? data?.prefs.savedYarns ?? [];

  const save = async (next: Prefs['savedYarns']) => {
    if (!account) return;
    const before = saved;
    setList(next); setMsg(null);
    try { await put(`/portal/prefs${qs({ accountId: account.id })}`, { savedYarns: next }); }
    catch (e) { setList(before); setMsg(e instanceof ApiError ? e.message : 'Could not save. Please try again.'); }
  };
  const all = (cat.data?.companies ?? []).flatMap((co) => co.deniers.map((d) => ({ key: d.itemId, label: `${co.name} ${d.name}`, sub: d.type })));
  const choices = all.filter((x) => !saved.some((s) => s.itemId === x.key));

  return (
    <Page
      header={<Hdr><IB icon="left" label="Back" onPress={() => router.back()} /><View style={{ flex: 1 }}><Txt size={17} w={600}>Saved yarns</Txt><Txt size={12} color="t3">Today&apos;s rate · tap to book</Txt></View></Hdr>}
      footer={<View style={{ paddingTop: 12, paddingHorizontal: 16, paddingBottom: 28, borderTopWidth: 1, borderTopColor: c.bd }}><Button large primary icon="plus" title="Add a yarn" disabled={!choices.length} onPress={() => setAdd(true)} /></View>}
      gap={10}>
      {msg ? <Notice tone="red" icon="alert" text={msg} /> : null}
      {(loading && !data) || (cat.loading && !cat.data) ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : !saved.length ? (
        <Empty icon="heart" title="No saved yarns yet" text="Save the yarns you book often to see their rate here." />
      ) : saved.map((s) => {
        const hit = findDenier(cat.data, s.itemId);
        const g = hit ? (s.grade && hit.d.grades[s.grade] ? s.grade : Object.keys(hit.d.grades)[0]) : null;
        const cell = hit && g ? hit.d.grades[g] : null;
        return (
          <Pressable key={s.itemId} disabled={!hit} onPress={() => router.push({ pathname: '/customer/denier', params: { itemId: String(s.itemId), ...(g ? { grade: g } : {}) } })}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14 }}>
            <Lg text={initials(hit?.co.name ?? '?')} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt w={600} numberOfLines={1}>{hit ? `${hit.co.name} ${hit.d.name}` : 'Not in today’s rates'}</Txt>
              <Txt size={12} color="t3" numberOfLines={1}>{hit ? [hit.d.type, g].filter(Boolean).join(' · ') : 'This yarn has no rate today'}</Txt>
            </View>
            {cell ? <Txt size={15} w={600} num>₹ {cell.rate.toFixed(2)}</Txt> : null}
            <Pressable hitSlop={10} accessibilityLabel="Remove from saved yarns" onPress={() => void save(saved.filter((x) => x.itemId !== s.itemId))}><Icon name="x" size={16} color={c.t3} /></Pressable>
          </Pressable>
        );
      })}
      <ChoiceSheet visible={add} title="Add a yarn" items={choices} value={null} onClose={() => setAdd(false)} onPick={(id) => void save([...saved, { itemId: id, grade: null }])} />
    </Page>
  );
}
