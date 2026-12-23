/** Customer app · Bills: every sale bill, paid or to pay, with transport; tap to get its PDF */
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { ApiError, qs } from '@/lib/api';
import { date, kg, rupees } from '@/lib/format';
import { openPdf } from '@/lib/pdf';
import { useSession } from '@/lib/session';
import type { BillRow } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { useTheme } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Initials, Row, Tag, Txt } from '@/ui/kit';
import { Empty, ErrorView, Loading, Notice, Page, TitleHeader } from '@/ui/layout';

export default function Bills() {
  const { c } = useTheme();
  const { account } = useSession();
  const { data, error, loading, refreshing, reload } = useApi<BillRow[]>(account ? `/portal/bills${qs({ accountId: account.id, limit: 100 })}` : null);
  const [opening, setOpening] = useState<number | null>(null);
  const [pdfErr, setPdfErr] = useState<string | null>(null);

  const open = async (b: BillRow) => {
    setOpening(b.id); setPdfErr(null);
    try { await openPdf(`/portal/bills/${b.id}/pdf${qs({ accountId: account?.id })}`, `Bill ${b.number}.pdf`); }
    catch (e) { setPdfErr(e instanceof ApiError ? e.message : 'Could not open the bill.'); }
    finally { setOpening(null); }
  };

  return (
    <Page header={<TitleHeader title="Bills" subtitle={account?.name} />} refreshing={refreshing} onRefresh={reload} gap={12}>
      {pdfErr ? <Notice tone="red" icon="alert" text={pdfErr} /> : null}
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : !data?.length ? (
        <Empty icon="file" title="No bills yet" text="Your sale bills show here as soon as goods are dispatched." />
      ) : (
        <View>
          {data.map((b, i) => (
            <Row key={b.id} last={i === data.length - 1} onPress={() => void open(b)}>
              <Initials icon="file" />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt w={500} numberOfLines={1}>{b.number}</Txt>
                <Txt size={12} color="t3" numberOfLines={1}>{date(b.date)} · {kg(b.qty)}{b.transporter ? ` · ${b.transporter}` : ''}{b.lrNo ? ` LR ${b.lrNo}` : ''}</Txt>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Txt w={600} num>{rupees(b.amount)}</Txt>
                {b.paid ? <Tag tone="green" label="Paid" /> : <Tag tone="orange" label={`${rupees(b.pending)} to pay`} />}
              </View>
              {opening === b.id ? <ActivityIndicator color={c.t3} /> : <Icon name="download" size={18} color={c.t3} />}
            </Row>
          ))}
        </View>
      )}
    </Page>
  );
}
