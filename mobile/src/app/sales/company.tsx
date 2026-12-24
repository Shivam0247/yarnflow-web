/** Sales app · Choose company group: only for a user of several groups (a main company and its branches each).
 *  A group's companies are shown together in the app, so a single group never asks. */
import { router } from 'expo-router';
import { View } from 'react-native';
import { initials } from '@/lib/format';
import { groupsOf, useSession } from '@/lib/session';
import { useTheme } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Button, Initials, Row, Txt } from '@/ui/kit';
import { BackHeader, Page, TitleHeader } from '@/ui/layout';
import { t } from '@/lib/i18n';

export default function Company() {
  const { c } = useTheme();
  const { sales, company, selectCompany, signOut } = useSession();
  if (!sales) return null;
  const back = !!sales.companyId;
  const groups = groupsOf(sales.user);
  const cur = company ? company.masterCompanyId ?? company.id : null;
  return (
    <Page header={back ? <BackHeader title={t('Choose company')} /> : <TitleHeader title={t('Choose company')} subtitle={t('Signed in as {name}', { name: sales.user.name })} />}>
      <View>
        {groups.map((g, i) => (
          <Row key={g.mcId} last={i === groups.length - 1} onPress={() => { void selectCompany(g.homeId).then(() => router.replace('/sales/home')); }}>
            <Initials text={initials(g.name)} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt w={500} numberOfLines={1}>{g.name}</Txt>
              <Txt size={12} color="t3" numberOfLines={1}>{g.count > 1 ? t('With {n} more companies', { n: g.count - 1 }) : ' '}</Txt>
            </View>
            {g.mcId === cur ? <Icon name="check" size={18} color={c.ok} stroke={2.25} /> : <Icon name="right" size={18} />}
          </Row>
        ))}
      </View>
      {!back && <Button title={t('Sign out')} icon="logout" onPress={() => void signOut().then(() => router.replace('/sales/login'))} />}
    </Page>
  );
}
