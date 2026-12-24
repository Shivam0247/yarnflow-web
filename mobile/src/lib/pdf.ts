/**
 * Open a bill's PDF (the ERP's own sale bill print). Phone: download with the sign-in, then the share sheet
 * (save to Files, send on WhatsApp, print). Web preview: open it in a new tab.
 */
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { ApiError, apiUrl, authHeaders, freshAuth } from './api';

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
  const dir = new Directory(Paths.cache, 'bills');
  if (!dir.exists) dir.create({ intermediates: true });
  const dest = new File(dir, fileName.replace(/[^\w.-]+/g, '_'));
  if (dest.exists) dest.delete();
  let file: File;
  try {
    file = await File.downloadFileAsync(url, dest, { headers: authHeaders() });
  } catch (e) {
    throw new ApiError(0, (e as Error)?.message?.includes('404') ? 'This bill was not found.' : 'Could not download the bill. Please check your connection.');
  }
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: fileName });
}

async function errorText(res: Response) {
  try { const j = (await res.json()) as { error?: { message?: string } }; return j.error?.message ?? `Could not open the bill (${res.status})`; } catch { return `Could not open the bill (${res.status})`; }
}
