/** Customer app · KYC & documents (Profile › KYC & documents): KYC status, firm details on file, the six document tiles */
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError, post, qs } from '@/lib/api';
import { mobile, dmyAt } from '@/lib/format';
import { useSession } from '@/lib/session';
import { KINDS, PickError, pickDocument, type Kind, type Source } from '@/lib/upload';
import { useApi } from '@/lib/useApi';
import { useTheme } from '@/theme';
import { UploadTile } from '@/ui/cust';
import { Hdr, IB, T } from '@/ui/d';
import { Txt } from '@/ui/kit';
import { ErrorView, Loading, Notice, Page } from '@/ui/layout';
import { t } from '@/lib/i18n';

type Docs = { status: string; submittedAt: string | null; decidedAt: string | null;
  firm: { gstin: string | null; pan: string | null; address: string | null; contactPerson: string | null; mobile: string | null };
  files: { id: number; kind: Kind; fileName: string; size: number; createdAt: string }[] };
const STATUS: Record<string, [string, 'green' | 'orange' | 'red']> = { APPROVED: ['KYC verified', 'green'], ON_FILE: ['KYC verified', 'green'], PENDING: ['Under review', 'orange'], REJECTED: ['Needs changes', 'red'] };

export default function Documents() {
  const { c } = useTheme();
  const { account } = useSession();
  const { data, error, loading, reload } = useApi<Docs>(account ? `/portal/documents${qs({ accountId: account.id })}` : null);
  const [busy, setBusy] = useState<Kind | null>(null);
  const [msg, setMsg] = useState<{ tone: 'red' | 'green'; text: string } | null>(null);

  const upload = async (kind: Kind, label: string, src: Source) => {
    if (!account) return;
    setMsg(null);
    try {
      const f = await pickDocument(src, kind);
      if (!f) return;
      setBusy(kind);
      await post(`/portal/documents${qs({ accountId: account.id })}`, { kind, fileName: f.fileName, contentType: f.contentType, data: f.data });
      setMsg({ tone: 'green', text: t('{doc} uploaded. The office will check it.', { doc: t(label) }) });
      reload();
    } catch (e) {
      setMsg({ tone: 'red', text: e instanceof PickError || e instanceof ApiError ? t(e.message) : t('Could not upload. Please try again.') });
    } finally { setBusy(null); }
  };
  const st = STATUS[data?.status ?? 'ON_FILE'] ?? STATUS.ON_FILE;
  const byKind = new Map((data?.files ?? []).map((f) => [f.kind, f]));
  const rows: [string, string][] = data ? [['GSTIN', data.firm.gstin ?? '—'], ['PAN', data.firm.pan ?? '—'], ['Address', data.firm.address ?? '—'],
    ['Contact', [data.firm.contactPerson, data.firm.mobile ? mobile(data.firm.mobile) : null].filter(Boolean).join(' · ') || '—']] : [];

  return (
    <Page
      header={
        <Hdr>
          <IB icon="left" label={t('Back')} onPress={() => router.back()} />
          <View style={{ flex: 1 }}><Txt size={17} w={600}>{t('KYC & documents')}</Txt><Txt size={12} color="t3">{t('{a} of {b} documents', { a: byKind.size, b: KINDS.length })}</Txt></View>
          {data ? <T tone={st[1]} label={st[0]} /> : null}
        </Hdr>
      }
      gap={14}>
      {loading && !data ? <Loading /> : error && !data ? <ErrorView error={error} onRetry={reload} /> : data ? (
        <>
          {msg ? <Notice tone={msg.tone} icon={msg.tone === 'red' ? 'alert' : 'check'} text={msg.text} /> : null}
          <View style={{ borderWidth: 1, borderColor: c.bd, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, gap: 8 }}>
            {rows.map(([k, v]) => (
              <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, minHeight: 22 }}><Txt color="t3">{t(k)}</Txt><Txt num style={{ flexShrink: 1, textAlign: 'right' }}>{v}</Txt></View>
            ))}
            {data.submittedAt ? <Txt size={12} color="t3">{t('KYC sent {when}', { when: dmyAt(data.submittedAt) })}{data.decidedAt ? ` · ${t('checked {when}', { when: dmyAt(data.decidedAt) })}` : ''}</Txt> : null}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Txt size={15} w={600}>{t('Documents')}</Txt><Txt size={13} color="t3">{t('{a} of {b}', { a: byKind.size, b: KINDS.length })}</Txt>
          </View>
          <View style={{ gap: 8 }}>
            {[0, 2, 4].map((i) => (
              <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
                {KINDS.slice(i, i + 2).map((k) => (
                  <UploadTile key={k.key} label={k.label} hint={k.hint} fileName={byKind.get(k.key)?.fileName ?? null} busy={busy === k.key} onPick={(s) => void upload(k.key, k.label, s)} />
                ))}
              </View>
            ))}
          </View>
          <Txt size={12} lh={17} color="t3">{t('To change your firm name, GSTIN, PAN or address, please call your sales contact — the office updates them in the party master.')}</Txt>
        </>
      ) : null}
    </Page>
  );
}
