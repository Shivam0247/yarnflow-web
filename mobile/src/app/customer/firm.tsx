/** Customer app · Choose firm (one mobile number registered on several firms) */
import { router } from 'expo-router';
import { View } from 'react-native';
import { initials } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Initials, Row, Txt } from '@/ui/kit';
import { BackHeader, Page } from '@/ui/layout';

export default function Firm() {
  const { c } = useTheme();
  const { customer, selectAccount } = useSession();
  if (!customer) return null;
  return (
    <Page header={<BackHeader title="Choose firm" subtitle="Your mobile number is registered with these firms" onBack={() => (router.canGoBack() ? router.back() : router.replace('/customer/home'))} />}>
      <View>
        {customer.accounts.map((a, i) => (
          <Row key={a.id} last={i === customer.accounts.length - 1} onPress={() => { void selectAccount(a.id).then(() => (router.canGoBack() ? router.back() : router.replace('/customer/home'))); }}>
            <Initials text={initials(a.name)} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt w={500} numberOfLines={1}>{a.name}</Txt>
              <Txt size={12} color="t3" numberOfLines={1}>{[a.city, a.gstin].filter(Boolean).join(' · ') || a.companyName}</Txt>
            </View>
            {a.id === customer.accountId && <Icon name="check" size={18} color={c.ok} stroke={2.25} />}
          </Row>
        ))}
      </View>
    </Page>
  );
}
