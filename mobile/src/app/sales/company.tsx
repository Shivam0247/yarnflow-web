/** Sales app · Choose company (users with access to several companies of the group) */
import { router } from 'expo-router';
import { View } from 'react-native';
import { initials } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useTheme } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Button, Initials, Row, Txt } from '@/ui/kit';
import { BackHeader, Page, TitleHeader } from '@/ui/layout';
import { t } from '@/lib/i18n';

export default function Company() {
  const { c } = useTheme();
  const { sales, selectCompany, signOut } = useSession();
  if (!sales) return null;
  const back = !!sales.companyId;
  return (
    <Page header={back ? <BackHeader title={t('Choose company')} /> : <TitleHeader title={t('Choose company')} subtitle={`Signed in as ${sales.user.name}`} />}>
      <View>
        {sales.user.companies.map((co, i) => (
          <Row key={co.id} last={i === sales.user.companies.length - 1} onPress={() => { void selectCompany(co.id).then(() => router.replace('/sales/home')); }}>
            <Initials text={initials(co.shortName || co.name)} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt w={500} numberOfLines={1}>{co.name}</Txt>
              <Txt size={12} color="t3" numberOfLines={1}>{[co.city, co.masterCompanyId ? 'Branch' : null].filter(Boolean).join(' · ') || ' '}</Txt>
            </View>
            {co.id === sales.companyId ? <Icon name="check" size={18} color={c.ok} stroke={2.25} /> : <Icon name="right" size={18} />}
          </Row>
        ))}
      </View>
      {!back && <Button title={t('Sign out')} icon="logout" onPress={() => void signOut().then(() => router.replace('/sales/login'))} />}
    </Page>
  );
}
