/** Profile › Appearance: System / Light / Dark (both apps) */
import { View } from 'react-native';
import { t } from '@/lib/i18n';
import { setMode, useMode, type Mode } from '@/theme/mode';
import { Seg } from './d';
import { Txt } from './kit';

export function ThemeSwitch() {
  const mode = useMode();
  return (
    <View style={{ gap: 8 }}>
      <Txt size={13} color="t3">{t('Appearance')}</Txt>
      <Seg<Mode> fill fs={13} value={mode} onChange={(m) => void setMode(m)}
        items={[{ key: 'system', label: t('System') }, { key: 'light', label: t('Light') }, { key: 'dark', label: t('Dark') }]} />
    </View>
  );
}
