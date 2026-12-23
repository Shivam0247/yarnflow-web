/** Customer app · Yarn rates (design: Catalog) */
import { View } from 'react-native';
import { Page } from '@/ui/layout';
import { RatesList } from '@/ui/RatesList';

export default function Rates() {
  return <Page scroll={false} header={<View />}><RatesList /></Page>;
}
