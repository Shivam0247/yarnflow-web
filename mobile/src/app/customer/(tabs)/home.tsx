/** Customer app · Home: the whole party group's outstanding and latest saudas (every firm of the number), booking, usual yarns */
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { qs } from '@/lib/api';
import { useCatalog, mainGrade, denierParams, findDenier } from '@/lib/catalog';
import { initials, rupees, r2s } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { useTheme } from '@/theme';
import { AGING, FirmRows, Hh, SaudaRowView, type Firms, type SaudaRow } from '@/ui/cust';
import { Box, Chg, Dot, Hdr, IB, Lg, T } from '@/ui/d';
import { Button, Logo, Txt } from '@/ui/kit';
import { ErrorView, Loading, Page } from '@/ui/layout';
import { t } from '@/lib/i18n';

type Home = { outstanding: { total: number; overdue: number; net: number; aging: number[]; creditLimit: number; creditDays: number; creditLeft: number | null }; company?: string };

/** a yarn this firm books often, and its last sauda */
/** a yarn this firm books often (GET /portal/usual-yarns) */
export type Usual = { itemId: number; brandId: number | null; brand: string | null; grade: string | null; name: string; times: number; totalQty: number; lastQty: number; lastRate: number; lastDate: string };

export default function HomeScreen() {
  const { c } = useTheme();
  const { account, customer, selectAccount } = useSession();
  const home = useApi<Home>(account ? `/portal/home${qs({ accountId: account.id })}` : null);
  const sd = useApi<{ rows: SaudaRow[] }>(customer ? `/portal/group/saudas${qs({ filter: 'all', limit: 6 })}` : null);
  // the latest saudas that still mean something (a cancelled one is in My saudas › All)
  const recent = (sd.data?.rows ?? []).filter((s) => s.status !== 'CANCELLED').slice(0, 3);
  const cat = useCatalog();
  // what this firm books most, with today's rate of each (tap: the yarn, with the kg booked last time)
  const usual = useApi<Usual[]>(account ? `/portal/usual-yarns${qs({ accountId: account.id })}` : null);
  const mine = (usual.data ?? []).slice(0, 4).map((u) => {
    const hit = findDenier(cat.data, u.itemId, u.brandId);
    const g = u.grade && hit?.d.grades[u.grade] ? u.grade : hit ? Object.keys(hit.d.grades)[0] : null;
    return { ...u, co: hit?.co.name ?? u.brand ?? '', cell: hit && g ? hit.d.grades[g] : null, g };
  });
  const one = home.data?.outstanding;

  // Today's rates in the main grade (A+ when sold), one denier from each company
  const grade = mainGrade(cat.data);
  const rates = grade ? (cat.data?.companies ?? []).flatMap((co) => {
    const d = co.deniers.find((x) => x.grades[grade]);
    return d ? [{ co: co.name, d: d.name, itemId: d.itemId, brandId: d.brandId, rate: d.grades[grade].rate, change: d.grades[grade].change }] : [];
  }).slice(0, 3) : [];
  const many = (customer?.accounts.length ?? 0) > 1;
  const all = useApi<Firms>(many ? '/portal/firms' : null);
  const group = all.data?.groups.length === 1 && all.data.firms.every((f) => f.groupId === all.data!.groups[0].id) ? all.data.groups[0].name : null;
  // the figures on top: the whole group when the number has several firms, else the firm
  const o = many ? (all.data ? { net: all.data.net, overdue: all.data.overdue, aging: all.data.aging, creditLimit: 0, creditDays: 0, creditLeft: null as number | null } : undefined) : one;
  const total = o ? o.aging.reduce((a, b) => a + b, 0) : 0;

  return (
    <Page
      header={
        <Hdr>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
            <Logo size={36} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt size={15} w={600} numberOfLines={1}>{many ? group ?? account?.groupName ?? account?.name : account?.name}</Txt>
              <Txt size={12} color="t3" numberOfLines={1}>{many ? [t('{n} firms', { n: customer?.accounts.length ?? 0 }), account?.city].filter(Boolean).join(' · ') : [home.data?.company ?? account?.companyName, account?.city].filter(Boolean).join(' · ')}</Txt>
            </View>
          </View>
          <IB icon="bell" label={t('Notifications')} dim onPress={() => router.navigate('/customer/saudas')} />
        </Hdr>
      }
      gap={20} refreshing={home.refreshing} onRefresh={() => { void home.reload(); void sd.reload(); void cat.reload(); if (many) void all.reload(); }}>
      {(many ? all.loading && !all.data : home.loading && !home.data) ? <Loading /> : (many ? all.error && !all.data : home.error && !home.data) ? <ErrorView error={(many ? all.error : home.error)!} onRetry={many ? all.reload : home.reload} /> : o ? (
        <Box>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <View>
              <Txt size={13} color="t3">{t(o.net < 0 ? 'Advance' : 'Outstanding')}{many ? ` · ${t('all firms')}` : ''}</Txt>
              <Txt size={26} lh={34} w={600} num style={{ letterSpacing: -0.26 }}>{rupees(Math.abs(o.net))} <Txt size={15} w={500} color="t3">{t(o.net < 0 ? 'Cr' : 'Dr')}</Txt></Txt>
            </View>
            {o.overdue > 0 && <T tone="red" label={t('{amount} overdue', { amount: rupees(o.overdue) })} />}
          </View>
          {total > 0 && (
            <>
              <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', gap: 2 }} accessibilityRole="image" accessibilityLabel={t('Outstanding by age')}>
                {o.aging.map((v, i) => (v > 0 ? <View key={i} style={{ flex: v / total, backgroundColor: AGING[i].color }} /> : null))}
              </View>
              <View style={{ flexDirection: 'row', columnGap: 16, rowGap: 4, flexWrap: 'wrap' }}>
                {o.aging.map((v, i) => (v > 0 ? <Dot key={i} color={AGING[i].color}>{AGING[i].label} {rupees(v)}</Dot> : null))}
              </View>
            </>
          )}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button flex title={t('View bills')} onPress={() => router.navigate({ pathname: '/customer/accounts', params: { tab: 'bills' } })} />
            <Button flex title={t('View ledger')} onPress={() => router.navigate({ pathname: '/customer/accounts', params: { tab: 'ledger' } })} />
          </View>
          {o.creditLimit > 0 && (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: c.bd, paddingTop: 10 }}>
              <Txt size={12} color="t3">{t('Credit limit')} {rupees(o.creditLimit)}{o.creditDays ? ` · ${t('{n} days', { n: o.creditDays })}` : ''}</Txt>
              <Txt size={12} w={500} color={(o.creditLeft ?? 0) > 0 ? 'ok' : 'hot'}>{rupees(Math.abs(o.creditLeft ?? 0))} {t((o.creditLeft ?? 0) >= 0 ? 'left' : 'over')}</Txt>
            </View>
          )}
        </Box>
      ) : null}

      {/* the one thing a customer comes to do: book (the yarn and grade are chosen on Yarn rates) */}
      <Button large primary icon="plus" title={t('Book a sauda')} onPress={() => router.navigate('/customer/rates')} />

      {many && all.data ? (
        <View style={{ gap: 4 }}>
          <Hh title={t('Your firms')} sub={t('{n} firms', { n: all.data.firms.length })}
            link={t('Outstanding')} onLink={() => router.navigate({ pathname: '/customer/accounts', params: { tab: 'outstanding' } })} />
          <FirmRows firms={all.data.firms} current={account?.id ?? null} onPick={(id) => { if (id !== account?.id) void selectAccount(id); }} />
        </View>
      ) : null}

      {mine.length ? (
        <View style={{ gap: 4 }}>
          <Hh title={t('Your usual yarns')} sub={t('today\'s rate')} link={t('All rates')} onLink={() => router.navigate('/customer/rates')} />
          {mine.map((u, i) => (
            <Pressable key={`${u.itemId}:${u.brandId ?? 0}:${u.grade ?? ''}`} accessibilityRole="button" accessibilityLabel={`${u.name} ${u.co} ${u.grade ?? ''}, ${t('book again')}`}
              onPress={() => router.push({ pathname: '/customer/denier', params: { ...denierParams({ itemId: u.itemId, brandId: u.brandId }, u.g), qty: String(u.lastQty) } })}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: i === mine.length - 1 ? 0 : 1, borderBottomColor: c.bd, opacity: pressed ? 0.7 : 1 })}>
              <Lg text={initials(u.co || u.name)} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt w={500} numberOfLines={1}>{u.name}</Txt>
                <Txt size={12} color="t3" numberOfLines={1}>{[u.co, u.grade].filter(Boolean).join(' · ')} · {t('last {kg} kg at {rate}', { kg: Math.round(u.lastQty).toLocaleString('en-IN'), rate: r2s(u.lastRate) })}</Txt>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                {u.cell ? <><Txt w={600} num>{r2s(u.cell.rate)}</Txt><Chg v={u.cell.change} /></> : <Txt size={12} color="t3">{cat.loading ? '…' : t('No rate today')}</Txt>}
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={{ gap: 4, display: mine.length ? 'none' : 'flex' }}>
        <Hh title={t('Today\'s {grade} rates', { grade: grade ?? '' })} sub={t('₹/kg + GST')} link={t('All grades')} onLink={() => router.navigate('/customer/rates')} />
        {cat.loading && !cat.data ? <Loading /> : rates.length ? rates.map((r, i) => (
          <Pressable key={`${r.itemId}:${r.brandId ?? 0}`} onPress={() => router.push({ pathname: '/customer/denier', params: denierParams(r, grade) })}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: i === rates.length - 1 ? 0 : 1, borderBottomColor: c.bd, opacity: pressed ? 0.7 : 1 })}>
            <Lg text={initials(r.co)} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt w={500}>{r.d}</Txt>
              <Txt size={12} color="t3">{r.co}</Txt>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Txt w={600} num>{r2s(r.rate)}</Txt>
              <Chg v={r.change} />
            </View>
          </Pressable>
        )) : <Txt size={13} color="t3" style={{ paddingVertical: 10 }}>{t('Today\'s rates are not out yet.')}</Txt>}
      </View>

      <View style={{ gap: 4 }}>
        <Hh title={t('Recent saudas')} link={t('View all')} onLink={() => router.navigate('/customer/saudas')} />
        {recent.length ? recent.map((s, i) => <SaudaRowView key={s.id} s={s} last={i === recent.length - 1} />)
          : sd.loading ? <Loading /> : <Txt size={13} color="t3" style={{ paddingVertical: 10 }}>{t('No saudas yet. Book one from Yarn rates.')}</Txt>}
      </View>
    </Page>
  );
}
