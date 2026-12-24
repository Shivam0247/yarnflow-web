/**
 * Sales app · log a call, WhatsApp or visit with a customer (Collections, Customer 360, Home).
 *
 * A call or WhatsApp about a payment is a Payment Followup (seen in the ERP's Payment Followup): what the party said,
 * when it will pay (or when to call again) and, if it named one, the amount. A visit is logged in the visit log with
 * where the phone was; a payment visit with a date is also the party's follow-up.
 */
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, post } from '@/lib/api';
import { here } from '@/lib/location';
import { sheetPanel } from './frame';
import { useTheme } from '@/theme';
import { Seg } from './d';
import { Button, Field, Input, Txt } from './kit';
import { Notice } from './layout';
import { dateLocale, t } from '@/lib/i18n';

export type Channel = 'CALL' | 'WHATSAPP' | 'VISIT';
type Purpose = 'PAYMENT' | 'ORDER' | 'OTHER';
export type FollowUp = { id: number; partyId: number; party: string; date: string; note: string; nextDate: string | null; amount: number | null;
  channel: Channel | null; by: string | null; status: string; paidSince: number; kept: boolean; lateDays: number };

const ist = () => new Date(Date.now() + 5.5 * 3_600_000);
const plus = (n: number) => new Date(ist().getTime() + n * 86_400_000).toISOString().slice(0, 10);
const label = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const CHOICES = [[1, 'Tomorrow'], [3, 'In 3 days'], [7, 'In a week'], [15, 'In 15 days'], [30, 'In a month']] as const;

type Props = { visible: boolean; party: { id: number; name: string }; channel?: Channel; onClose: () => void; onSaved: (what: string) => void };

export function FollowSheet(props: Props) {
  return (
    <Modal visible={props.visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={props.onClose}>
      {/* mounted each time it opens: nothing typed earlier carries over */}
      {props.visible ? <Body {...props} /> : null}
    </Modal>
  );
}

function Body({ party, channel: first = 'CALL', onClose, onSaved }: Props) {
  const { c } = useTheme();
  const ins = useSafeAreaInsets();
  const [channel, setChannel] = useState<Channel>(first);
  const [purpose, setPurpose] = useState<Purpose>('PAYMENT');
  const [note, setNote] = useState('');
  const [days, setDays] = useState(3);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const visit = channel === 'VISIT';
  const payment = !visit || purpose === 'PAYMENT';
  const next = plus(days);
  const amt = Number(amount.replace(/[^\d.]/g, '')) || 0;
  const need = !note.trim() && (!visit || purpose === 'OTHER');

  const save = async () => {
    setBusy(true); setErr(null);
    try {
      if (visit) {
        const at = await here();
        await post('/sales-app/visits', { partyId: party.id, purpose, note: note.trim(), lat: at?.lat ?? null, lng: at?.lng ?? null,
          ...(purpose === 'PAYMENT' ? { nextDate: next, amount: amt || null } : {}) });
        onSaved(t(at ? 'Visit logged' : 'Visit logged (without location)'));
      } else {
        await post(`/sales-app/customers/${party.id}/followups`, { channel, note: note.trim(), nextDate: next, amount: amt || null });
        onSaved(amt ? t('Promise of ₹ {amount} by {date} saved', { amount: Math.round(amt).toLocaleString('en-IN'), date: label(next) }) : t('Follow-up on {date} saved', { date: label(next) }));
      }
      onClose();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : t('Could not save. Please try again.'));
    } finally { setBusy(false); }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'web' ? undefined : 'padding'} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }}>
      <Pressable style={{ flex: 1 }} onPress={busy ? undefined : onClose} accessibilityLabel={t('Close')} />
      <View style={{ ...sheetPanel, backgroundColor: c.bg, borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: '88%' }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: Math.max(ins.bottom, 16) + 4, gap: 14 }}>
          <View>
            <Txt size={18} w={600}>{t(visit ? 'Log a visit' : 'Log a follow-up')}</Txt>
            <Txt size={13} color="t3" numberOfLines={1}>{party.name}</Txt>
          </View>
          <Seg<Channel> fs={13} value={channel} onChange={setChannel} items={[{ key: 'CALL', label: 'Call' }, { key: 'WHATSAPP', label: 'WhatsApp' }, { key: 'VISIT', label: 'Visit' }]} />
          {visit ? <Seg<Purpose> fs={13} value={purpose} onChange={setPurpose} items={[{ key: 'PAYMENT', label: 'Payment' }, { key: 'ORDER', label: 'Order' }, { key: 'OTHER', label: 'Other' }]} /> : null}
          <Field label={visit ? 'What happened' : 'What they said'}>
            <Input value={note} onChangeText={setNote} multiline maxLength={1000} placeholder={payment ? 'e.g. Will pay after the bill from their buyer comes' : 'e.g. Showed the new 150D, wants a sample'}
              style={{ height: 84, paddingTop: 12, textAlignVertical: 'top' }} />
          </Field>
          {payment ? (
            <>
              <Field label={amt ? 'Will pay by' : 'Will pay by / call again on'} hint={label(next)}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {CHOICES.map(([n, l]) => {
                    const on = n === days;
                    return (
                      <Pressable key={n} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => setDays(n)}
                        style={{ height: 34, paddingHorizontal: 12, borderRadius: 17, justifyContent: 'center', borderWidth: 1, borderColor: on ? c.t1 : c.bd, backgroundColor: on ? c.s2 : c.bg }}>
                        <Txt size={13} w={on ? 600 : 400}>{t(l)}</Txt>
                      </Pressable>
                    );
                  })}
                </View>
              </Field>
              <Field label={t('Amount promised (optional)')}>
                <Input value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="₹" maxLength={12} />
              </Field>
            </>
          ) : null}
          {visit ? <Txt size={12} color="t3">{t('Your location is saved with the visit, if you allow it.')}</Txt> : null}
          {err ? <Notice tone="red" icon="alert" text={err} /> : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title={t('Cancel')} onPress={onClose} disabled={busy} flex />
            <Button primary title={t('Save')} loading={busy} disabled={need} onPress={() => void save()} flex />
          </View>
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}
