/** Start: each app goes to its own screens — signed in or not, and (Sales) whether a company is chosen. */
import { Redirect } from 'expo-router';
import { VARIANT } from '@/lib/config';
import { useSession } from '@/lib/session';

export default function Start() {
  const { customer, sales } = useSession();
  if (VARIANT === 'customer') return <Redirect href={customer ? '/customer/home' : '/customer/login'} />;
  if (!sales) return <Redirect href="/sales/login" />;
  return <Redirect href={sales.companyId ? '/sales/home' : '/sales/company'} />;
}
