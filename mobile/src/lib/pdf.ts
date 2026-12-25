/**
 * Open a PDF from the server (a bill, a ledger or the outstanding statement, all the ERP's own prints). Phone: download with the sign-in, then the share sheet
 * (save to Files, send on WhatsApp, print). Web preview: open it in a new tab.
 */
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { ApiError, apiUrl, authHeaders, freshAuth } from './api';
import { t } from './i18n';

export async function openPdf(path: string, fileName: string) {
  const url = apiUrl(path);
  await freshAuth();
  if (Platform.OS === 'web') {
    const res = await fetch(url, { headers: authHeaders() });
    if (!res.ok) throw new ApiError(res.status, await errorText(res));
    const blob = await res.blob();
    const href = URL.createObjectURL(blob);
    window.open(href, '_blank');
    setTimeout(() => URL.revokeObjectURL(href), 60_000);
    return;
  }
  const dir = new Directory(Paths.cache, 'pdf');
  if (!dir.exists) dir.create({ intermediates: true });
  const dest = new File(dir, fileName.replace(/[^\w.-]+/g, '_'));
  if (dest.exists) dest.delete();
  let file: File;
  try {
    file = await File.downloadFileAsync(url, dest, { headers: authHeaders() });
  } catch (e) {
    const m = (e as Error)?.message ?? '';
    throw new ApiError(0, t(m.includes('404') ? 'This document was not found.' : m.includes('401') ? 'Please sign in again.' : 'Could not download the PDF. Please check your connection.'));
  }
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: fileName });
}

async function errorText(res: Response) {
  try { const j = (await res.json()) as { error?: { message?: string } }; return j.error?.message ?? t('Could not open the PDF ({status})', { status: res.status }); } catch { return t('Could not open the PDF ({status})', { status: res.status }); }
}
