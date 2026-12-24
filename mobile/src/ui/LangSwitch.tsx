/** English · ગુજરાતી · हिन्दी — the language choice on the sign-in screens (the Profile has it too) */
import { Pressable, View } from 'react-native';
import { LANGS, setLang, useLang } from '@/lib/i18n';
import { useTheme } from '@/theme';
import { Txt } from './kit';

export function LangSwitch({ onPick }: { onPick?: (pref: string) => void }) {
  const { c } = useTheme();
  const lang = useLang();
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: 4, backgroundColor: c.s1, borderRadius: 9, padding: 3, alignSelf: 'flex-start' }}>
      {LANGS.map((l) => {
        const on = l.key === lang;
        return (
          <Pressable key={l.key} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => { void setLang(l.key); onPick?.(l.pref); }}
            style={{ paddingHorizontal: 10, height: 28, borderRadius: 7, justifyContent: 'center', backgroundColor: on ? c.bg : 'transparent' }}>
            <Txt size={13} w={on ? 600 : 400} color={on ? 't1' : 't3'}>{l.label}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}
