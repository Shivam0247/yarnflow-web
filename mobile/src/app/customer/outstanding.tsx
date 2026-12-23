/** Customer app · Outstanding: bills to pay, overdue first (from the ERP's outstanding, every company of the group) */
import { View } from 'react-native';
import { qs } from '@/lib/api';
import { date, plural, rupees } from '@/lib/format';
import { useSession } from '@/lib/session';
import type { Outstanding as Os } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { Card, Divider, Initials, KV, Row, Tag, Txt } from '@/ui/kit';
import { BackHeader, Empty, ErrorView, Loading, Page } from '@/ui/layout';

export default function Outstanding() {
  const { account } = useSession();
  const { data, error, loading, refreshing, reload } = useApi<Os>(account ? `/portal/outstanding${qs({ accountId: account.id })}` : null);
  const many = new Set(data?.bills.map((b) => b.companyId)).size > 1;

  return (
    <Page header={<BackHeader title="Outstanding" subtitle={account?.name} />} refreshing={refreshing} onRefresh={reload}>
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : data ? (
        <>
          <Card filled style={{ gap: 2 }}>
            <Txt size={13} color="t3">{data.net < 0 ? 'Your advance with us' : 'Total to pay'}</Txt>
            <Txt size={28} lh={34} w={600} num>{rupees(Math.abs(data.net))}</Txt>
            <View style={{ height: 8 }} />
            <KV k="Bills to pay" v={rupees(data.total)} />
            {data.overdue > 0 && <KV k="of which overdue" v={rupees(data.overdue)} tone="hot" />}
            {data.dueSoon > 0 && <KV k="Due in the next 7 days" v={rupees(data.dueSoon)} />}
            {data.onAccount > 0.005 && <KV k="Earlier balance (not against a bill)" v={rupees(data.onAccount)} />}
            {data.onAccount < -0.005 && <KV k="Payments not yet set against bills" v={`− ${rupees(-data.onAccount)}`} tone="ok" />}
            {Math.abs(data.onAccount) > 0.005 && <><Divider /><KV k={data.net < 0 ? 'Advance' : 'Total to pay'} v={rupees(Math.abs(data.net))} strong /></>}
            {data.creditDays > 0 && <KV k="Credit days" v={`${data.creditDays} days`} />}
          </Card>
          {!data.bills.length ? (data.net > 0.005 ? <Txt size={13} color="t2">No bill is pending; the balance above is from earlier entries. See the Ledger for details.</Txt> : <Empty icon="check" title="Nothing to pay" text="All your bills are paid. Thank you!" />) : (
            <View>
              <Txt size={15} w={600} style={{ marginBottom: 2 }}>{plural(data.bills.length, 'bill')} to pay</Txt>
              {data.bills.map((b, i) => (
                <Row key={`${b.companyId}-${b.id}`} last={i === data.bills.length - 1}>
                  <Initials icon="file" />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Txt w={500} numberOfLines={1}>{b.number}</Txt>
                    <Txt size={12} color="t3" numberOfLines={1}>{date(b.date)}{b.dueDate ? ` · due ${date(b.dueDate)}` : ''}{many ? ` · ${b.companyName}` : ''}</Txt>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Txt w={600} num>{rupees(b.pending)}</Txt>
                    {b.overdueDays > 0 ? <Tag tone="red" label={`${b.overdueDays} days overdue`} /> : <Tag label={`${b.ageDays ?? 0} days`} />}
                  </View>
                </Row>
              ))}
            </View>
          )}
        </>
      ) : null}
    </Page>
  );
}
