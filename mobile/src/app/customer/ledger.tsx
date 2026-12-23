/** Customer app · Ledger: opening, every bill and payment with the running balance, closing (this financial year) */
import { useState } from 'react';
import { View } from 'react-native';
import { qs } from '@/lib/api';
import { date, dateLong, rupees } from '@/lib/format';
import { useSession } from '@/lib/session';
import type { Ledger as L } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { Card, Initials, KV, Row, Segments, Txt } from '@/ui/kit';
import { BackHeader, Empty, ErrorView, Loading, Page } from '@/ui/layout';

const TYPE: Record<string, string> = {
  SALE_BILL: 'Bill', RECEIPT: 'Payment received', SALE_RETURN: 'Goods returned', CREDIT_NOTE: 'Credit note', DEBIT_NOTE: 'Debit note', JOURNAL: 'Adjustment', PAYMENT: 'Payment made', OPENING: 'Opening'
};
const bal = (n: number, t: 'DR' | 'CR') => `${rupees(n)} ${t === 'DR' ? 'Dr' : 'Cr'}`;

export default function Ledger() {
  const { account } = useSession();
  const [companyId, setCompanyId] = useState<string>('');
  const { data, error, loading, refreshing, reload } = useApi<L>(account ? `/portal/ledger${qs({ accountId: account.id, companyId })}` : null);

  return (
    <Page header={<BackHeader title="Ledger" subtitle={data ? `${data.companyName} · ${dateLong(data.from)} to ${dateLong(data.to)}` : account?.name} />}
      refreshing={refreshing} onRefresh={reload} gap={12}>
      {data && data.companies.length > 1 && (
        <Segments value={String(data.companyId)} onChange={setCompanyId} options={data.companies.map((c) => ({ value: String(c.id), label: c.name }))} />
      )}
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : data ? (
        <>
          <Card filled style={{ gap: 2 }}>
            <KV k="Opening balance" v={bal(data.opening, data.openingType)} />
            <KV k="Bills and debits" v={rupees(data.totalDebit)} />
            <KV k="Payments and credits" v={rupees(data.totalCredit)} />
            <KV k="Closing balance" v={bal(data.closing, data.closingType)} strong />
          </Card>
          <Txt size={12} color="t3">Dr = you owe us · Cr = we owe you</Txt>
          {!data.entries.length ? <Empty icon="book" title="No entries this year" /> : (
            <View>
              {data.entries.map((e, i) => (
                <Row key={e.id} last={i === data.entries.length - 1}>
                  <Initials icon={e.credit > 0 ? 'wallet' : 'file'} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Txt w={500} numberOfLines={1}>{(e.type && TYPE[e.type]) || 'Entry'}{e.number ? ` ${e.number}` : ''}</Txt>
                    <Txt size={12} color="t3" numberOfLines={1}>{date(e.date)}{e.narration ? ` · ${e.narration}` : ''}</Txt>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    {e.debit > 0 ? <Txt w={600} num>{rupees(e.debit)}</Txt> : <Txt w={600} num color="ok">− {rupees(e.credit)}</Txt>}
                    <Txt size={12} color="t3" num>{bal(e.balance, e.balanceType)}</Txt>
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
