/** Sales app · Rates (design: Rates — the list the customers see; a denier opens its grades, lots and stock) */
import { View } from 'react-native';
import { Page } from '@/ui/layout';
import { RatesList } from '@/ui/RatesList';

export default function SalesRates() {
  return <Page scroll={false} header={<View />}><RatesList staff /></Page>;
}
