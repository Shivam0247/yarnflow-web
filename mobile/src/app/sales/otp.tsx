/** Sales app · Enter the 6-digit code sent on WhatsApp */
import { router, useLocalSearchParams } from 'expo-router';
import { post, type Tokens } from '@/lib/api';
import { groupsOf, useSession } from '@/lib/session';
import type { StaffUser } from '@/lib/types';
import { CodeEntry, type OtpSent } from '@/ui/CodeEntry';

export default function SalesOtp() {
  const p = useLocalSearchParams<{ mobile: string; to: string; dev?: string }>();
  const { signInSales } = useSession();
  return (
    <CodeEntry p={{ ...p, channel: 'whatsapp' }} sms={false}
      verifyCode={async (code) => {
        const r = await post<Tokens & { user: StaffUser }>('/sales-app/verify', { mobile: p.mobile, code });
        await signInSales(r, r.user);
        router.replace(groupsOf(r.user).length > 1 ? '/sales/company' : '/sales/home');
      }}
      sendAgain={() => post<OtpSent>('/sales-app/otp', { mobile: p.mobile })} />
  );
}
