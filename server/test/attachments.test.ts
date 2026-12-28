import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getApp, login, makeUser, makeWorld, type World } from './helpers.js';

/** the old File Upload / "Upload Document" (DocMst): documents kept against bills, orders and brokers */
let w: World;
let other: World;
let billId: number;

const PDF = Buffer.from('%PDF-1.4\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);

/** a multipart upload as the browser sends it */
function form(fields: Record<string, string>, file: { name: string; type: string; data: Buffer }) {
  const b = '----yf' + Math.random().toString(16).slice(2);
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`), file.data, Buffer.from(`\r\n--${b}--\r\n`));
  return { payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${b}` } };
}

async function upload(api: World['api'], fields: Record<string, string>, file: { name: string; type: string; data: Buffer }) {
  const f = form(fields, file);
  const r = await w.app.inject({ method: 'POST', url: '/api/attachments', payload: f.payload,
    headers: { ...f.headers, authorization: 'Bearer ' + api.token, 'x-company-id': String(api.companyId), 'x-fy-id': String(api.fyId) } });
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
}

beforeAll(async () => {
  w = await makeWorld('Docs');
  other = await makeWorld('Docs other');
  const bill = await w.api.ok(w.api.post('/vouchers/purchase-bills', { date: '2026-04-05', partyId: w.supplier.id, refNo: 'SUP-77', refDate: '2026-04-05', lines: [
    { itemId: w.item.id, lotNo: 'D1', grade: 'A', qty: 100, pcs: 2, rate: 150 }
  ] }));
  billId = bill.id;
});
afterAll(async () => (await getApp()).close());

describe('documents on entries and masters', () => {
  it('uploads a PDF on a purchase bill, lists it and sends it back as it was', async () => {
    const r = await upload(w.api, { entity: 'voucher', id: String(billId), note: 'supplier bill copy' }, { name: 'SUP-77 bill.pdf', type: 'application/pdf', data: PDF });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ fileName: 'SUP-77 bill.pdf', mime: 'application/pdf', size: PDF.length });
    const list = await w.api.ok(w.api.get(`/attachments?entity=voucher&id=${billId}`));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ fileName: 'SUP-77 bill.pdf', note: 'supplier bill copy', uploadedBy: w.admin.name });
    const d = await w.app.inject({ method: 'GET', url: `/api/attachments/${r.body.id}/file`, headers: { authorization: 'Bearer ' + w.api.token, 'x-company-id': String(w.api.companyId), 'x-fy-id': String(w.api.fyId) } });
    expect(d.statusCode).toBe(200);
    expect(d.headers['content-type']).toBe('application/pdf');
    expect(String(d.headers['content-disposition'])).toBe(`inline; filename*=UTF-8''SUP-77%20bill.pdf`);
    expect(d.rawPayload.equals(PDF)).toBe(true);
  });

  it('keeps documents on a party group / broker too (old "Mistry")', async () => {
    const r = await upload(w.api, { entity: 'person', id: String(w.broker.id) }, { name: 'rate card.png', type: 'image/png', data: PNG });
    expect(r.status).toBe(201);
    expect(await w.api.ok(w.api.get(`/attachments?entity=person&id=${w.broker.id}`))).toHaveLength(1);
  });

  it('refuses programs, renamed files and folder tricks in the name', async () => {
    expect((await upload(w.api, { entity: 'voucher', id: String(billId) }, { name: 'setup.exe', type: 'application/octet-stream', data: Buffer.from('MZ') })).body.error.message).toMatch(/Only PDF/);
    expect((await upload(w.api, { entity: 'voucher', id: String(billId) }, { name: 'bill.pdf', type: 'application/pdf', data: Buffer.from('MZ\x90\x00 not a pdf') })).body.error.message).toMatch(/not a real \.pdf/);
    const r = await upload(w.api, { entity: 'voucher', id: String(billId) }, { name: '../../etc/passwd.txt', type: 'text/plain', data: Buffer.from('hello') });
    expect(r.status).toBe(201);
    expect(r.body.fileName).toBe('passwd.txt');
  });

  it('refuses a file over 15 MB', async () => {
    const big = Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(15 * 1024 * 1024 + 10)]);
    const r = await upload(w.api, { entity: 'voucher', id: String(billId) }, { name: 'big.pdf', type: 'application/pdf', data: big });
    expect(r.status).toBe(400);
    expect(r.body.error.message).toMatch(/larger than 15 MB/);
  });

  it('another business can neither see, fetch, add to nor remove these documents', async () => {
    const [att] = await w.api.ok(w.api.get(`/attachments?entity=voucher&id=${billId}`));
    expect((await other.api.get(`/attachments?entity=voucher&id=${billId}`)).status).toBe(404);
    expect((await other.api.get(`/attachments/${att.id}/file`)).status).toBe(404);
    expect((await upload(other.api, { entity: 'voucher', id: String(billId) }, { name: 'x.pdf', type: 'application/pdf', data: PDF })).status).toBe(404);
    expect((await other.api.del(`/attachments/${att.id}`)).status).toBe(404);
  });

  it('a viewer sees the documents but cannot add or remove them; a writer removes one and its file is gone', async () => {
    const u = await makeUser(w.db, 'VIEWER', [w.company.id]);
    const viewer = await login(w.app, u.email, u.password, w.company.id, w.fy.id);
    const list = await viewer.ok(viewer.get(`/attachments?entity=voucher&id=${billId}`));
    expect(list.length).toBe(2);
    expect((await upload(viewer, { entity: 'voucher', id: String(billId) }, { name: 'x.pdf', type: 'application/pdf', data: PDF })).status).toBe(403);
    expect((await viewer.del(`/attachments/${list[0].id}`)).status).toBe(403);
    await w.api.ok(w.api.del(`/attachments/${list[0].id}`));
    expect((await w.api.get(`/attachments/${list[0].id}/file`)).status).toBe(404);
    expect(await w.api.ok(w.api.get(`/attachments?entity=voucher&id=${billId}`))).toHaveLength(1);
  });
});
