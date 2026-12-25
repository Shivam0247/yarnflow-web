/** Customer app · Enter the 6-digit code (sent by SMS or on WhatsApp) */
import { router, useLocalSearchParams } from 'expo-router';
import { post, type Tokens } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { PortalAccount } from '@/lib/types';
import { CodeEntry, type OtpSent } from '@/ui/CodeEntry';

export default function Otp() {
  const p = useLocalSearchParams<{ mobile: string; to: string; channel?: string; dev?: string }>();
  const { signInCustomer } = useSession();
  return (
    <CodeEntry p={p}
      verifyCode={async (code) => {
        const r = await post<Tokens & { mobile: string; accounts: PortalAccount[] }>('/portal/verify', { mobile: p.mobile, code });
        await signInCustomer(r, r.mobile, r.accounts);
        // straight to Home: it shows every firm of the number together (a firm is picked where it matters: booking, ledger)
        router.replace('/customer/home');
      }}
      sendAgain={(channel) => post<OtpSent>('/portal/otp', { mobile: p.mobile, channel })} />
  );
}
