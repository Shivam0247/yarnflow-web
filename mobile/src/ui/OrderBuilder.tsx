/**
 * The lines of an order: kg for each item, and (optionally) an offer below today's rate.
 * Used by the Customer app (Place an order) and the Sales app (Book a sauda for a party).
 */
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { basket, type BasketLine } from '@/lib/basket';
import { rate, rupees } from '@/lib/format';
import { useTheme } from '@/theme';
import { Icon } from './Icon';
import { Card, Input, Txt } from './kit';
import { t } from '@/lib/i18n';

const toNum = (t: string) => { const n = Number(t.replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };

export function OrderLineEditor({ l, offerLabel, anyRate }: { l: BasketLine; offerLabel?: string; /** staff: a rate above today's is allowed too */ anyRate?: boolean }) {
  const { c } = useTheme();
  const [qty, setQty] = useState(l.qty ? String(l.qty) : '');
  const [offerOpen, setOfferOpen] = useState(l.offer !== null);
  const [offer, setOffer] = useState(l.offer ? String(l.offer) : '');
  const r = l.offer && l.offer > 0 ? l.offer : l.listRate;
  const offerBad = offerOpen && offer !== '' && (toNum(offer) <= 0 || (!anyRate && toNum(offer) >= l.listRate));

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt w={600} numberOfLines={1}>{l.itemName}</Txt>
          <Txt size={12} color="t3" numberOfLines={1}>{[l.brandName, l.grade].filter(Boolean).join(' · ') || t('Any brand')} · {t('today {rate}/kg', { rate: rate(l.listRate) })}</Txt>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Remove {name}', { name: l.itemName })} hitSlop={10} onPress={() => basket.remove(l.key)}>
          <Icon name="x" size={18} color={c.t3} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <Input
          value={qty} placeholder={t('Quantity')} keyboardType="decimal-pad" inputMode="decimal" accessibilityLabel={t('Quantity of {name} in kg', { name: l.itemName })}
          onChangeText={(t) => { const v = t.replace(/[^0-9.]/g, ''); setQty(v); basket.update(l.key, { qty: toNum(v) }); }}
          style={{ flex: 1 }} invalid={qty !== '' && toNum(qty) <= 0}
        />
        <Txt size={15} w={500} color="t2">{t('kg')}</Txt>
      </View>
      {offerOpen ? (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Txt size={15} w={500} color="t2">₹</Txt>
            <Input
              value={offer} placeholder={anyRate ? t('Rate per kg') : t('Your rate (below {rate})', { rate: l.listRate })} keyboardType="decimal-pad" inputMode="decimal" accessibilityLabel={t('Your rate for {name}', { name: l.itemName })}
              onChangeText={(t) => { const v = t.replace(/[^0-9.]/g, ''); setOffer(v); const n = toNum(v); basket.update(l.key, { offer: n > 0 && (anyRate || n < l.listRate) ? n : null }); }}
              style={{ flex: 1 }} invalid={offerBad}
            />
            <Pressable hitSlop={8} onPress={() => { setOfferOpen(false); setOffer(''); basket.update(l.key, { offer: null }); }} accessibilityRole="button">
              <Txt size={13} w={500} color="t2">{t('Remove')}</Txt>
            </Pressable>
          </View>
          <Txt size={12} color={offerBad ? 'hot' : 't3'}>{offerBad ? (anyRate ? t('Enter a rate') : t('An offer must be below today\'s rate ({rate})', { rate: rate(l.listRate) })) : t(anyRate ? 'Below the minimum rate, the sauda goes for approval.' : 'An offer below today’s rate needs our approval.')}</Txt>
        </View>
      ) : (
        <Pressable onPress={() => setOfferOpen(true)} hitSlop={6} accessibilityRole="button" style={{ alignSelf: 'flex-start' }}>
          <Txt size={13} w={500} style={{ textDecorationLine: 'underline' }}>{offerLabel ? t(offerLabel) : t('Make an offer')}</Txt>
        </Pressable>
      )}
      {l.qty > 0 && (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Txt size={13} color="t3">{l.qty.toLocaleString('en-IN')} kg × {rate(r)}</Txt>
          <Txt size={13} w={600} num>{rupees(l.qty * r)}{l.gstRate ? <Txt size={12} color="t3"> {t('+ GST')}</Txt> : null}</Txt>
        </View>
      )}
    </Card>
  );
}

/** quick totals of the basket (before the server's exact quote) */
export function basketTotals(lines: BasketLine[]) {
  let qty = 0, taxable = 0, gst = 0;
  for (const l of lines) {
    if (l.qty <= 0) continue;
    const r = l.offer && l.offer > 0 ? l.offer : l.listRate;
    qty += l.qty; taxable += l.qty * r; gst += (l.qty * r * (l.gstRate ?? 0)) / 100;
  }
  return { qty, taxable, gst, total: taxable + gst, ready: lines.length > 0 && lines.every((l) => l.qty > 0) };
}
