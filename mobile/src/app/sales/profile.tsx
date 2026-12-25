/** Sales app · Profile: who I am, language, app lock, sign out (a user of several company groups: switch group) */
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useLockSetting } from '@/lib/appLock';
import { initials } from '@/lib/format';
import { groupsOf, useSession } from '@/lib/session';
import { Icon } from '@/ui/Icon';
import { Card, Initials, KV, Row, Txt } from '@/ui/kit';
import { BackHeader, ConfirmSheet, Notice, Page } from '@/ui/layout';
import { t } from '@/lib/i18n';
import { LangSwitch } from '@/ui/LangSwitch';
import { ThemeSwitch } from '@/ui/ThemeSwitch';

export default function Profile() {
  const { sales, signOut } = useSession();
  const [out, setOut] = useState(false);
  const lock = useLockSetting();
  if (!sales) return null;
  const u = sales.user;
  const groups = groupsOf(u);
  return (
    <Page header={<BackHeader title={t('Profile')} />}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Initials text={initials(u.name)} size={44} />
          <View style={{ flex: 1 }}><Txt size={16} w={600}>{u.name}</Txt><Txt size={12} color="t3">{u.email}</Txt></View>
        </View>
        <View>
          <KV k="Role" v={u.role.charAt(0) + u.role.slice(1).toLowerCase()} />
        </View>
      </Card>
      <View>
        {groups.length > 1 && (
          <Row onPress={() => router.push('/sales/company')}>
            <Initials icon="building" /><View style={{ flex: 1 }}><Txt w={500}>{t('Switch company')}</Txt><Txt size={12} color="t3">{t('{n} companies', { n: groups.length })}</Txt></View><Icon name="right" size={18} />
          </Row>
        )}
        {lock.shown ? (
          <Row onPress={() => void lock.toggle()}>
            <Initials icon="lock" /><View style={{ flex: 1 }}><Txt w={500}>{t('App lock')}</Txt><Txt size={12} color="t3">{t('Fingerprint, face or phone PIN to open the app')}</Txt></View>
            <Txt w={500} color={lock.on ? 't1' : 't3'}>{t(lock.on ? 'On' : 'Off')}</Txt>
          </Row>
        ) : null}
        <Row>
          <Initials icon="language" /><View style={{ flex: 1, gap: 8 }}><Txt w={500}>{t('Language')}</Txt><LangSwitch /></View>
        </Row>
        <Row>
          <Initials icon="theme" /><View style={{ flex: 1 }}><ThemeSwitch /></View>
        </Row>
        <Row onPress={() => setOut(true)} last>
          <Initials icon="logout" /><View style={{ flex: 1 }}><Txt w={500}>{t('Sign out')}</Txt></View>
        </Row>
      </View>
      {lock.msg ? <Notice tone="orange" icon="lock" text={lock.msg} /> : null}
      <Txt size={12} color="t3" center>{t('Version')} {Constants.expoConfig?.version ?? '1.0.0'}</Txt>
      <ConfirmSheet visible={out} title={t('Sign out?')} text={t('This phone stops getting notifications until you sign in again.')} confirm={t('Sign out')} danger
        onConfirm={() => { setOut(false); void signOut().then(() => router.replace('/sales/login')); }} onClose={() => setOut(false)} />
    </Page>
  );
}
