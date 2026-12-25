/** Customer app · Delivery addresses (Profile): the firm's own address, the other firms of its group, and the delivery parties the group has used */
import { router } from 'expo-router';
import { View } from 'react-native';
import { qs } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';
import { useTheme } from '@/theme';
import { Hdr, IB, T } from '@/ui/d';
import { Icon } from '@/ui/Icon';
import { Txt } from '@/ui/kit';
import { ErrorView, Loading, Page } from '@/ui/layout';
import { t } from '@/lib/i18n';

type Addr = { id: number | null; accountId: number | null; name: string; address: string; own: boolean; firm: boolean };

export default function Addresses() {
  const { c } = useTheme();
  const { account } = useSession();
  const { data, error, loading, reload } = useApi<Addr[]>(account ? `/portal/addresses${qs({ accountId: account.id })}` : null);
  return (
    <Page header={<Hdr><IB icon="left" label={t('Back')} onPress={() => router.back()} /><View style={{ flex: 1 }}><Txt size={17} w={600}>{t('Delivery addresses')}</Txt><Txt size={12} color="t3">{t('Choose one when booking a sauda')}</Txt></View></Hdr>} gap={10}>
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : (
        <>
          {(data ?? []).map((a) => (
            <View key={String(a.accountId ?? a.id)} style={{ flexDirection: 'row', gap: 12, borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14 }}>
              <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: c.s2, alignItems: 'center', justifyContent: 'center' }}><Icon name="pin" size={16} color={c.t2} /></View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Txt w={600} style={{ flexShrink: 1 }}>{a.own ? t('Registered address') : a.name}</Txt>{a.own ? <T small tone="gray" label={t('Default')} /> : a.firm ? <T small tone="gray" label={t('Firm of your group')} /> : null}</View>
                <Txt size={13} color="t2">{a.address}</Txt>
              </View>
            </View>
          ))}
          <Txt size={12} lh={17} color="t3">{t('To add a new delivery address (another unit or a job worker), tell your sales contact — the office adds it as a delivery party.')}</Txt>
        </>
      )}
    </Page>
  );
}
