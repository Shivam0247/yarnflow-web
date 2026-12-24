/** Customer app tabs (design: Component · Tab bar) — Home, Yarn rates, Saudas, Accounts, Profile */
import { useEffect } from 'react';
import { put, qs } from '@/lib/api';
import { setCatalogAccount } from '@/lib/catalog';
import { LANGS, useLang } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { CUST_TABS as TABS } from '@/ui/cust';
import { TabsLayout } from '@/ui/layout';

/** the language last saved with the firm's preferences on this run (saved once per firm and language) */
let savedLang = '';

export default function CustomerTabs() {
  const { account } = useSession();
  const lang = useLang();
  useEffect(() => { setCatalogAccount(account?.id ?? null); }, [account?.id]);
  // the language chosen on this phone (also on the sign-in screen) goes with the firm's preferences, so its
  // notifications come in that language
  useEffect(() => {
    if (!account) return;
    const key = `${account.id}:${lang}`;
    if (savedLang === key) return;
    savedLang = key;
    const pref = LANGS.find((l) => l.key === lang)?.pref ?? 'English';
    void put(`/portal/prefs${qs({ accountId: account.id })}`, { language: pref }).catch(() => { savedLang = ''; });
  }, [account, lang]);
  return <TabsLayout tabs={TABS} padH={6} />;
}
