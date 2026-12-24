/** Sales app · Stock report (design: StockReport — Summary / Deniers / Alerts) */
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dmyAt, hm, plural } from '@/lib/format';
import { useApi } from '@/lib/useApi';
import { useSide } from '@/ui/frame';
import { useTheme } from '@/theme';
import { IB, Pills, T } from '@/ui/d';
import { Txt } from '@/ui/kit';
import { ErrorView, Loading, Page } from '@/ui/layout';
import { t } from '@/lib/i18n';

type Tab = 'sum' | 'den' | 'al';
type Report = {
  at: string; oldDays: number; lowKg: number;
  summary: { total: number; free: number; reserved: number; pending: number; lots: number };
  companies: { name: string; deniers: number; total: number; free: number; lots: number }[];
  grades: { grade: string; free: number; lots: number }[];
  deniers: { itemId: number; name: string; company: string; type: string; total: number; free: number; reserved: number; pending: number; lots: number; grades: string[] }[];
  alerts: {
    old: { lot: string; ageDays: number; itemId: number; grade: string; name: string; free: number; rate: number | null }[];
    low: { lot: string; itemId: number; grade: string; name: string; free: number }[];
    wait: { voucherId: number; type: string; so: string; party: string; name: string; qty: number; waiting: boolean }[];
    out: { itemId: number; name: string; grade: string; rate: number }[];
  };
};
const kg = (n: number) => Math.round(n).toLocaleString('en-IN');

function H2({ title, s }: { title: string; s?: string }) {
  return <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}><Txt size={15} w={600}>{t(title)}</Txt>{s ? <Txt size={12} color="t3">{t(s)}</Txt> : null}</View>;
}
function Row({ onPress, children, last }: { onPress?: () => void; children: ReactNode; last?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable disabled={!onPress} onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.bd, opacity: pressed ? 0.7 : 1 })}>
      {children}
    </Pressable>
  );
}

export default function StockReport() {
  const ins = useSafeAreaInsets();
  const side = useSide(16);
  const { c, dark } = useTheme();
  const [tab, setTab] = useState<Tab>('sum');
  const [co, setCo] = useState<string | null>(null);
  const { data, error, loading, refreshing, reload } = useApi<Report>('/sales-app/stock-report');
  const warn = dark ? '#FB923C' : '#C2410C';
  const nAlerts = data ? data.alerts.old.length + data.alerts.low.length + data.alerts.wait.length : 0;
  const open = (itemId: number, grade?: string) => router.push({ pathname: '/sales/denier', params: { itemId: String(itemId), ...(grade ? { grade } : {}) } });

  const share = () => {
    if (!data) return;
    const s = data.summary;
    void Share.share({ message: `Stock ${dmyAt(data.at)} ${hm(data.at)}\nFree to sell: ${kg(s.free)} kg\nIn godown: ${kg(s.total)} kg · ${s.lots} active lots\nReserved ${kg(s.reserved)} · Pending ${kg(s.pending)}\n\n${data.companies.map((x) => `${x.name}: ${kg(x.free)} kg free`).join('\n')}` });
  };

  const body = () => {
    if (!data) return null;
    const s = data.summary;
    if (tab === 'sum') {
      const mx = Math.max(1, ...data.companies.map((x) => x.free));
      return (
        <>
          <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 14, padding: 14, gap: 12 }}>
            <View>
              <Txt size={13} color="t3">{t('Free to sell')}</Txt>
              <Txt size={30} lh={36} w={700} num>{kg(s.free)} <Txt size={15} w={500} color="t3">{t('kg')}</Txt></Txt>
              <Txt size={12} color="t3">{t('{kg} kg in godown', { kg: kg(s.total) })} · {t('{n} active lots', { n: s.lots })}</Txt>
            </View>
            <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: c.s3 }}>
              <View style={{ width: `${s.total ? (s.reserved / s.total) * 100 : 0}%`, backgroundColor: c.t1 }} /><View style={{ width: `${s.total ? (s.pending / s.total) * 100 : 0}%`, backgroundColor: '#EA580C' }} />
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {[[c.t1, 'Reserved', s.reserved], ['#EA580C', 'Pending', s.pending], [c.bd2, 'Free', s.free]].map(([col, k, v]) => (
                <View key={k as string} style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: col as string }} /><Txt size={12} color="t3">{t(k as string)}</Txt></View>
                  <Txt size={15} w={600} num>{kg(v as number)}</Txt>
                </View>
              ))}
            </View>
          </View>
          <View style={{ gap: 8 }}>
            <H2 title="Needs attention" s="tap to see" />
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {[[data.alerts.old.length, 'old lots · sell first'], [data.alerts.low.length, 'lots running low'], [data.alerts.wait.length, 'saudas waiting']].map(([n, l]) => (
                <Pressable key={l as string} onPress={() => setTab('al')} style={{ flex: 1, borderWidth: 1, borderColor: c.bd, borderRadius: 12, padding: 10 }}>
                  <Txt size={20} lh={26} w={700} style={{ color: '#C2410C' }}>{String(n)}</Txt>
                  <Txt size={12} w={500} color="t2">{t(l as string)}</Txt>
                </Pressable>
              ))}
            </View>
          </View>
          <View>
            <H2 title="By company" s="kg free" />
            {data.companies.map((x, i) => (
              <Row key={x.name} last={i === data.companies.length - 1} onPress={() => { setCo(x.name); setTab('den'); }}>
                <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}><Txt size={13} w={600} color="t2">{x.name.charAt(0)}</Txt></View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt w={600}>{x.name}</Txt>
                  <Txt size={12} color="t3">{t(x.deniers === 1 ? '{n} denier' : '{n} deniers', { n: x.deniers })} · {t('{kg} kg in godown', { kg: kg(x.total) })}</Txt>
                  <View style={{ height: 4, borderRadius: 2, backgroundColor: c.s3, overflow: 'hidden', marginTop: 6 }}><View style={{ height: 4, width: `${(x.free / mx) * 100}%`, backgroundColor: c.t1 }} /></View>
                </View>
                <View style={{ alignItems: 'flex-end' }}><Txt w={600} num>{kg(x.free)} kg</Txt><Txt size={12} color="t3">{t('{n} lots', { n: x.lots })}</Txt></View>
              </Row>
            ))}
          </View>
          {data.grades.length ? (
            <View style={{ gap: 8 }}>
              <H2 title="By grade" s="kg free" />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {data.grades.map((g) => (
                  <View key={g.grade} style={{ width: '32%', flexGrow: 1, backgroundColor: c.s1, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10 }}>
                    <Txt size={12} w={600} color="t3">{g.grade}</Txt><Txt size={15} w={600} num>{kg(g.free)}</Txt><Txt size={11} color="t3">{t('{n} lots', { n: g.lots })}</Txt>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
        </>
      );
    }
    if (tab === 'den') {
      const names = [...new Set(data.deniers.map((d) => d.company))];
      const cur = co && names.includes(co) ? co : data.companies[0]?.name ?? names[0];
      const rows = data.deniers.filter((d) => d.company === cur);
      const mx = Math.max(1, ...rows.map((d) => d.free));
      return (
        <View style={{ gap: 10, marginTop: -4 }}>
          <Pills items={data.companies.map((x) => ({ key: x.name, label: x.name, n: x.deniers }))} value={cur} onChange={setCo} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 4, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: c.bd }}>
            <Txt size={11} w={600} color="t3">{cur} · {rows.length} {rows.length === 1 ? 'denier' : 'deniers'}</Txt><Txt size={11} w={600} color="t3">{t('kg free')}</Txt>
          </View>
          <View>
            {rows.map((d, i) => (
              <Row key={d.itemId} last={i === rows.length - 1} onPress={() => open(d.itemId)}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt size={15} w={600}>{d.name}</Txt>
                  <Txt size={12} color="t3" numberOfLines={1}>{t(d.lots === 1 ? '{n} lot' : '{n} lots', { n: d.lots })}{d.grades.length ? ` · ${d.grades.join(', ')}` : ` · ${t('no stock')}`}</Txt>
                  <View style={{ width: '70%', height: 4, borderRadius: 2, backgroundColor: c.s3, overflow: 'hidden', marginTop: 6 }}><View style={{ height: 4, width: `${(d.free / mx) * 100}%`, backgroundColor: c.t1 }} /></View>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Txt size={16} w={600} num style={{ color: d.free <= 0.5 ? c.t3 : d.free < data.lowKg ? warn : c.t1 }}>{d.free > 0.5 ? kg(d.free) : t('No stock')}</Txt>
                  {d.reserved + d.pending > 0.5 ? <Txt size={12} color="t3" num>{t('{kg} booked', { kg: kg(d.reserved + d.pending) })}</Txt> : null}
                </View>
              </Row>
            ))}
          </View>
        </View>
      );
    }
    const secs = [
      { t: 'Sell first', s: t('{n} lots older than {days} days', { n: data.alerts.old.length, days: data.oldDays }), rows: data.alerts.old.map((x) => ({ key: 'o' + x.lot + x.itemId, a: x.lot, tag: t('{n} days', { n: x.ageDays }), b: x.name, v: `${kg(x.free)} kg`, v2: x.rate ? `₹ ${x.rate.toFixed(2)}` : '', warn: false, go: () => open(x.itemId, x.grade) })) },
      { t: 'Running low', s: t('{n} lots under {kg} kg', { n: data.alerts.low.length, kg: kg(data.lowKg) }), rows: data.alerts.low.map((x) => ({ key: 'l' + x.lot + x.itemId, a: x.lot, tag: '', b: x.name, v: `${kg(x.free)} kg`, v2: t('left'), warn: true, go: () => open(x.itemId, x.grade) })) },
      { t: 'Booked, waiting for stock', s: plural(data.alerts.wait.length, 'sauda'), rows: data.alerts.wait.map((x) => ({ key: 'w' + x.voucherId, a: `${x.so} · ${x.party}`, tag: '', b: x.name, v: `${kg(x.qty)} kg`, v2: t(x.waiting ? 'waiting' : 'booked'), warn: false,
        go: x.waiting && x.type === 'SALES_ORDER' ? () => router.push(`/sales/review/${x.voucherId}`) : undefined })) },
      { t: 'No stock right now', s: t('{n} grades', { n: data.alerts.out.length }), rows: data.alerts.out.map((x) => ({ key: 'n' + x.itemId + x.grade, a: x.name, tag: '', b: t('Grade {g} · rate ₹ {rate} · still bookable', { g: x.grade, rate: x.rate.toFixed(2) }), v: t('No lot'), v2: '', warn: false, muted: true, go: () => open(x.itemId, x.grade) })) }
    ];
    return (
      <>
        {secs.map((sec) => (
          <View key={sec.t}>
            <H2 title={sec.t} s={sec.s} />
            {sec.rows.map((x, i) => (
              <Row key={x.key} last={i === sec.rows.length - 1} onPress={x.go}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Txt w={600} numberOfLines={1} style={{ flexShrink: 1 }}>{x.a}</Txt>{x.tag ? <T small tone="orange" label={x.tag} /> : null}</View>
                  <Txt size={12} color="t3" numberOfLines={1}>{x.b}</Txt>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Txt w={600} num style={{ color: 'muted' in x && x.muted ? c.t3 : x.warn ? warn : c.t1 }}>{x.v}</Txt>
                  {x.v2 ? <Txt size={12} color="t3" num>{x.v2}</Txt> : null}
                </View>
              </Row>
            ))}
          </View>
        ))}
      </>
    );
  };

  return (
    <Page
      header={
        <View style={{ paddingTop: Math.max(ins.top, 36) + 8, paddingHorizontal: side, gap: 10, backgroundColor: c.bg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <View><Txt size={22} lh={28} w={600} accessibilityRole="header">{t('Stock')}</Txt><Txt size={13} color="t3">{data ? `${dmyAt(data.at)} · ${hm(data.at)}` : ' '}</Txt></View>
            <IB icon="share" label={t('Share stock report')} dim onPress={share} />
          </View>
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: c.bd, marginHorizontal: -16, paddingHorizontal: 16 }}>
            {([['sum', 'Summary', 0], ['den', 'Deniers', 0], ['al', 'Alerts', nAlerts]] as const).map(([k, l, n]) => {
              const on = k === tab;
              return (
                <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setTab(k)}
                  style={{ flex: 1, height: 42, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: on ? c.t1 : 'transparent', marginBottom: -1 }}>
                  <Txt w={on ? 600 : 500} color={on ? 't1' : 't3'}>{t(l)}</Txt>
                  {n > 0 ? <View style={{ minWidth: 18, height: 18, paddingHorizontal: 5, borderRadius: 9, backgroundColor: '#EA580C', alignItems: 'center', justifyContent: 'center' }}><Txt size={11} lh={14} w={600} style={{ color: '#fff' }}>{String(n)}</Txt></View> : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      }
      gap={22} refreshing={refreshing} onRefresh={reload}>
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : body()}
    </Page>
  );
}
