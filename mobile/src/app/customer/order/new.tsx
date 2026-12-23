/** Customer app · Place an order: kg per item (and an optional offer), then Review */
import { router } from 'expo-router';
import { View } from 'react-native';
import { basket, useBasket } from '@/lib/basket';
import { kg, rupees } from '@/lib/format';
import { Button, Field, Input, Txt } from '@/ui/kit';
import { BackHeader, Empty, Footer, Notice, Page } from '@/ui/layout';
import { basketTotals, OrderLineEditor } from '@/ui/OrderBuilder';

export default function NewOrder() {
  const b = useBasket();
  const t = basketTotals(b.lines);

  return (
    <Page
      header={<BackHeader title="Place an order" subtitle="Rates are today's, per kg" />}
      footer={b.lines.length ? (
        <Footer>
          {t.qty > 0 && (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Txt size={13} color="t2">{kg(t.qty)}</Txt>
              <Txt size={13} w={600} num>about {rupees(t.total)} with GST</Txt>
            </View>
          )}
          <Button primary title="Review order" disabled={!t.ready} onPress={() => router.push('/customer/order/review')} />
        </Footer>
      ) : undefined}
      gap={12}>
      {!b.lines.length ? (
        <Empty icon="yarn" title="Choose items from today's rates" text="Tap ＋ next to an item to add it to your order."
          action={<Button small primary title="Today's rates" onPress={() => router.navigate('/customer/rates')} style={{ marginTop: 8 }} />} />
      ) : (
        <>
          {b.lines.map((l) => <OrderLineEditor key={l.key} l={l} />)}
          <Button small title="Add another item" icon="plus" onPress={() => router.navigate('/customer/rates')} />
          {!t.ready && <Notice tone="grey" text="Enter the quantity (kg) for every item." />}
          <Field label="Note for us" hint="Optional: delivery date, transport, colour…">
            <Input value={b.remark} onChangeText={basket.setRemark} maxLength={180} multiline style={{ height: 72, paddingTop: 12, textAlignVertical: 'top' }} />
          </Field>
        </>
      )}
    </Page>
  );
}
