/** Customer app · Account: my firm, outstanding, ledger, switch firm, log out */
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { initials, mobile, rupees } from '@/lib/format';
import { useSession } from '@/lib/session';
import { Icon, type IconName } from '@/ui/Icon';
import { Card, Initials, KV, Row, Txt } from '@/ui/kit';
import { ConfirmSheet, Page, TitleHeader } from '@/ui/layout';

function MenuRow({ icon, label, sub, onPress, last }: { icon: IconName; label: string; sub?: string; onPress: () => void; last?: boolean }) {
  return (
    <Row onPress={onPress} last={last}>
      <Icon name={icon} size={20} />
      <View style={{ flex: 1 }}><Txt w={500}>{label}</Txt>{sub ? <Txt size={12} color="t3">{sub}</Txt> : null}</View>
      <Icon name="right" size={18} />
    </Row>
  );
}

export default function Account() {
  const { account, customer, signOut } = useSession();
  const [out, setOut] = useState(false);
  if (!account || !customer) return null;
  const many = customer.accounts.length > 1;

  return (
    <Page header={<TitleHeader title="Account" />}>
      <Card>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Initials text={initials(account.name)} size={44} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt size={16} w={600} numberOfLines={2}>{account.name}</Txt>
            <Txt size={12} color="t3">{[account.city, account.gstin ? `GSTIN ${account.gstin}` : null].filter(Boolean).join(' · ')}</Txt>
          </View>
        </View>
        <View>
          <KV k="Signed in with" v={`+91 ${mobile(customer.mobile)}`} />
          {account.creditLimit > 0 && <KV k="Credit limit" v={rupees(account.creditLimit)} />}
          {account.creditDays > 0 && <KV k="Credit days" v={`${account.creditDays} days`} />}
          <KV k="Supplier" v={account.companyName} />
        </View>
      </Card>

      <View>
        <MenuRow icon="wallet" label="Outstanding" sub="Bills to pay, overdue first" onPress={() => router.push('/customer/outstanding')} />
        <MenuRow icon="book" label="Ledger" sub="Every bill and payment, with balance" onPress={() => router.push('/customer/ledger')} />
        {many && <MenuRow icon="building" label="Switch firm" sub={`${customer.accounts.length} firms on this number`} onPress={() => router.push('/customer/firm')} />}
        <MenuRow icon="logout" label="Log out" onPress={() => setOut(true)} last />
      </View>

      <Txt size={12} color="t3" center>Version {Constants.expoConfig?.version ?? '1.0.0'}</Txt>
      <ConfirmSheet visible={out} title="Log out?" text="You will need a new OTP to log in again." confirm="Log out" danger
        onConfirm={() => { setOut(false); void signOut().then(() => router.replace('/customer/login')); }} onClose={() => setOut(false)} />
    </Page>
  );
}
