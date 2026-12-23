/** Customer app · Review order: the ERP prices it (today's rate, offer, GST), then Place order */
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { ApiError, post } from '@/lib/api';
import { basket, useBasket } from '@/lib/basket';
import { kg, rate, rupees } from '@/lib/format';
import { useSession } from '@/lib/session';
import type { Quote } from '@/lib/types';
import { Button, Card, Divider, KV, Tag, Txt } from '@/ui/kit';
import { BackHeader, ConfirmSheet, ErrorView, Footer, Loading, Notice, Page } from '@/ui/layout';

export default function Review() {
  const { account } = useSession();
  const b = useBasket();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [qErr, setQErr] = useState<ApiError | null>(null);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dup, setDup] = useState<string | null>(null);

  const body = useCallback((confirmDuplicate?: boolean) => ({ accountId: account?.id, lines: basket.payload(), remark: basket.get().remark.trim() || null, ...(confirmDuplicate ? { confirmDuplicate: true } : {}) }), [account]);

  /** the ERP prices the order (today's rates, offers, GST): on open, and again after "Try again" */
  const [attempt, setAttempt] = useState(0);
  const hasLines = b.lines.length > 0;
  useEffect(() => {
    if (!hasLines) return;
    let alive = true;
    post<Quote>('/portal/quote', body()).then(
      (q) => { if (alive) { setQuote(q); setQErr(null); } },
      (e) => { if (alive) setQErr(e instanceof ApiError ? e : new ApiError(0, String(e))); }
    );
    return () => { alive = false; };
  }, [hasLines, body, attempt]);
  const retry = () => { setQErr(null); setAttempt((n) => n + 1); };

  const place = async (confirmDuplicate?: boolean) => {
    setPlacing(true); setError(null);
    try {
      const o = await post<{ id: number; number: string }>('/portal/orders', body(confirmDuplicate));
      basket.clear();
      setDup(null);
      router.dismissAll();
      router.push({ pathname: '/customer/order/[id]', params: { id: String(o.id), placed: '1' } });
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : 'Could not place the order. Please try again.';
      if (msg.startsWith('DUPLICATE:')) setDup(msg.slice('DUPLICATE:'.length));
      else { setDup(null); setError(msg); }
    } finally { setPlacing(false); }
  };

  if (!b.lines.length) {
    return <Page header={<BackHeader title="Review order" />}><Notice text="Your order is empty." /><Button title="Today's rates" onPress={() => router.navigate('/customer/rates')} /></Page>;
  }

  return (
    <Page
      header={<BackHeader title="Review order" subtitle={account?.name} />}
      footer={quote ? (
        <Footer>
          {error ? <Notice tone="red" icon="alert" text={error} /> : null}
          <Button primary title={`Place order · ${rupees(quote.total)}`} loading={placing} onPress={() => void place()} />
        </Footer>
      ) : undefined}>
      {!quote && !qErr ? <Loading label="Pricing your order…" /> : qErr ? <ErrorView error={qErr} onRetry={retry} /> : quote ? (
        <>
          <View>
            {quote.lines.map((l, i) => (
              <View key={i} style={{ paddingVertical: 10, gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Txt w={600} numberOfLines={1}>{l.itemName}</Txt>
                    <Txt size={12} color="t3">{[l.brandName, l.grade].filter(Boolean).join(' · ') || 'Any brand'}</Txt>
                  </View>
                  <Txt w={600} num>{rupees(l.taxable)}</Txt>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Txt size={13} color="t2" num>{kg(l.qty)} × {rate(l.rate)}</Txt>
                  {l.offer && <Tag tone="orange" label={`Your offer · today ${rate(l.listRate)}`} />}
                </View>
                {i < quote.lines.length - 1 && <View style={{ height: 10 }} />}
                {i < quote.lines.length - 1 && <Divider />}
              </View>
            ))}
          </View>

          <Card filled style={{ gap: 2 }}>
            <KV k="Quantity" v={kg(quote.qty)} />
            <KV k="Amount" v={rupees(quote.taxable)} />
            <KV k="GST" v={rupees(quote.gst)} />
            <Divider />
            <KV k="Total" v={rupees(quote.total)} strong />
          </Card>

          {quote.reasons.length ? (
            <Notice tone="orange" icon="alert" text={`This order will wait for our approval: ${quote.reasons.join(', ').toLowerCase()}. We'll notify you as soon as it is approved.`} />
          ) : (
            <Notice tone="green" icon="check" text="We'll confirm your order shortly and notify you when it is approved." />
          )}
          {b.remark ? <KV k="Your note" v={b.remark} /> : null}
          <Txt size={12} color="t3">Your order gets a number at once. You can cancel it while it waits for approval.</Txt>
        </>
      ) : null}

      <ConfirmSheet visible={!!dup} title="Place it again?" text={dup ?? ''} confirm="Place again" busy={placing} onConfirm={() => void place(true)} onClose={() => setDup(null)} />
    </Page>
  );
}
