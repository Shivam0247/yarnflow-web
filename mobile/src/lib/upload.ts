/**
 * Pick a document for KYC: a photo from the camera or gallery, or a PDF / image file.
 * Returns it as base64 for POST /portal/kyc/:id/files and /portal/documents (6 MB at most).
 */
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';

export type Picked = { fileName: string; contentType: string; data: string; size: number };
export type Source = 'camera' | 'photos' | 'file';
export const MAX_BYTES = 6 * 1024 * 1024;

export class PickError extends Error {}

const bytesOf = (b64: string) => Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);

function check(p: Picked): Picked {
  if (p.size > MAX_BYTES) throw new PickError('This file is larger than 6 MB. Please choose a smaller one.');
  if (!/^(application\/pdf|image\/(jpeg|png|webp|heic))$/.test(p.contentType)) throw new PickError('Please choose a PDF or a photo.');
  return p;
}

export async function pickDocument(source: Source, name: string): Promise<Picked | null> {
  if (source === 'file') {
    const r = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'], base64: true, copyToCacheDirectory: true });
    if (r.canceled || !r.assets?.[0]) return null;
    const a = r.assets[0];
    let data = a.base64 ?? '';
    if (data.startsWith('data:')) data = data.slice(data.indexOf(',') + 1);
    if (!data) throw new PickError('Could not read this file. Please try another.');
    return check({ fileName: a.name || `${name}.pdf`, contentType: a.mimeType || 'application/pdf', data, size: bytesOf(data) });
  }
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new PickError('Please allow the camera in your phone settings to take a photo.');
  }
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6, base64: true, allowsEditing: false };
  const r = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (r.canceled || !r.assets?.[0]) return null;
  const a = r.assets[0];
  if (!a.base64) throw new PickError('Could not read this photo. Please try again.');
  const type = a.mimeType && /^image\/(jpeg|png|webp|heic)$/.test(a.mimeType) ? a.mimeType : 'image/jpeg';
  return check({ fileName: a.fileName || `${name}.jpg`, contentType: type, data: a.base64, size: bytesOf(a.base64) });
}

/** the KYC documents, in the design's order, with the hint each empty tile shows */
export const KINDS = [
  { key: 'gst_certificate', label: 'GST certificate', hint: 'PDF or photo', required: true },
  { key: 'aadhaar_front', label: 'Aadhaar · front', hint: 'PDF or photo', required: true },
  { key: 'aadhaar_back', label: 'Aadhaar · back', hint: 'PDF or photo', required: true },
  { key: 'pan', label: 'PAN card', hint: 'PDF or photo', required: true },
  { key: 'cancelled_cheque', label: 'Cancelled cheque', hint: 'Photo', required: true },
  { key: 'factory_photo', label: 'Factory photo', hint: 'Optional', required: false }
] as const;
export type Kind = (typeof KINDS)[number]['key'];
