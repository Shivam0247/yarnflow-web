/** Sales app · Profile: who I am, switch company, sign out */
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useLockSetting } from '@/lib/appLock';
import { initials } from '@/lib/format';
import { useSession } from '@/lib/session';
import { Icon } from '@/ui/Icon';
import { Card, Initials, KV, Row, Txt } from '@/ui/kit';
import { BackHeader, ConfirmSheet, Notice, Page } from '@/ui/layout';

export default function Profile() {
  const { sales, company, signOut } = useSession();
  const [out, setOut] = useState(false);
  const lock = useLockSetting();
  if (!sales) return null;
  const u = sales.user;
  return (
    <Page header={<BackHeader title="Profile" />}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Initials text={initials(u.name)} size={44} />
          <View style={{ flex: 1 }}><Txt size={16} w={600}>{u.name}</Txt><Txt size={12} color="t3">{u.email}</Txt></View>
        </View>
        <View>
          <KV k="Role" v={u.role.charAt(0) + u.role.slice(1).toLowerCase()} />
          <KV k="Company" v={company?.name ?? '—'} />
        </View>
      </Card>
      <View>
        {u.companies.length > 1 && (
          <Row onPress={() => router.push('/sales/company')}>
            <Initials icon="building" /><View style={{ flex: 1 }}><Txt w={500}>Switch company</Txt><Txt size={12} color="t3">{u.companies.length} companies</Txt></View><Icon name="right" size={18} />
          </Row>
        )}
        {lock.shown ? (
          <Row onPress={() => void lock.toggle()}>
            <Initials icon="lock" /><View style={{ flex: 1 }}><Txt w={500}>App lock</Txt><Txt size={12} color="t3">Fingerprint, face or phone PIN to open the app</Txt></View>
            <Txt w={500} color={lock.on ? 't1' : 't3'}>{lock.on ? 'On' : 'Off'}</Txt>
          </Row>
        ) : null}
        <Row onPress={() => setOut(true)} last>
          <Initials icon="logout" /><View style={{ flex: 1 }}><Txt w={500}>Sign out</Txt></View>
        </Row>
      </View>
      {lock.msg ? <Notice tone="orange" icon="lock" text={lock.msg} /> : null}
      <Txt size={12} color="t3" center>Version {Constants.expoConfig?.version ?? '1.0.0'}</Txt>
      <ConfirmSheet visible={out} title="Sign out?" text="This phone stops getting notifications until you sign in again." confirm="Sign out" danger
        onConfirm={() => { setOut(false); void signOut().then(() => router.replace('/sales/login')); }} onClose={() => setOut(false)} />
    </Page>
  );
}
