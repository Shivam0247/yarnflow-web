/** Customer app · Choose firm (one number on several firms, or a party group's number): each firm with what it owes */
import { router } from 'expo-router';
import { View } from 'react-native';
import { rupees } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { FirmRows, type Firms } from '@/ui/cust';
import { Hdr, IB } from '@/ui/d';
import { Txt } from '@/ui/kit';
import { ErrorView, Loading, Page } from '@/ui/layout';

export default function Firm() {
  const { customer, selectAccount } = useSession();
  const { data, error, loading, reload } = useApi<Firms>('/portal/firms');
  const back = () => (router.canGoBack() ? router.back() : router.replace('/customer/home'));
  if (!customer) return null;
  const group = data?.groups.length === 1 && data.firms.every((f) => f.groupId === data.groups[0].id) ? data.groups[0].name : null;
  return (
    <Page header={<Hdr><IB icon="left" label="Back" onPress={back} /><View style={{ flex: 1 }}><Txt size={17} w={600}>{group ?? 'Your firms'}</Txt><Txt size={12} color="t3">Choose the firm to book and pay for</Txt></View></Hdr>} gap={12}>
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : data ? (
        <>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Txt size={13} color="t3">{data.firms.length} firms · all together</Txt>
            <Txt size={13} w={600} num>{rupees(Math.abs(data.net))}{data.net < -0.5 ? ' Cr' : ''}{data.overdue > 0.5 ? ` · ${rupees(data.overdue)} overdue` : ''}</Txt>
          </View>
          <FirmRows firms={data.firms} current={customer.accountId} onPick={(id) => { void selectAccount(id).then(back); }} />
        </>
      ) : null}
    </Page>
  );
}
