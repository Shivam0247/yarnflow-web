/**
 * Documents kept against an entry or a master — the old File Upload / "Upload Document" (DocMst): a purchase bill's
 * PDF, a sale bill, an order, a broker's sheet. The file goes to the server's upload folder under a random name; the
 * row keeps its own name, type and size. Only files of an office kind are taken (PDF, pictures, Excel, Word, CSV, text)
 * and at most 15 MB. Anyone who can open the entry sees its documents; adding and removing need a writing role.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { config } from '../config.js';
import { forbidden, notFound, unprocessable } from '../lib/errors.js';
import { MASTER_WRITE, type Ctx } from './context.js';
import { assertRight, formOfDoc } from './rights.js';

export const MAX_BYTES = 15 * 1024 * 1024;
/** extension → the type it is served as */
const KINDS: Record<string, string> = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  csv: 'text/csv', txt: 'text/plain'
};
/** what the file really starts with (so a renamed program is not taken as a PDF) */
const MAGIC: Record<string, (b: Buffer) => boolean> = {
  pdf: (b) => b.subarray(0, 5).toString() === '%PDF-',
  jpg: (b) => b[0] === 0xff && b[1] === 0xd8, jpeg: (b) => b[0] === 0xff && b[1] === 0xd8,
  png: (b) => b.subarray(1, 4).toString() === 'PNG',
  webp: (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP',
  xlsx: (b) => b[0] === 0x50 && b[1] === 0x4b, docx: (b) => b[0] === 0x50 && b[1] === 0x4b,
  xls: (b) => b[0] === 0xd0 && b[1] === 0xcf, doc: (b) => b[0] === 0xd0 && b[1] === 0xcf,
  csv: (b) => !b.includes(0), txt: (b) => !b.includes(0)
};
const WRITERS = MASTER_WRITE;

type Entity = 'voucher' | 'account' | 'person';
const isEntity = (e: unknown): e is Entity => e === 'voucher' || e === 'account' || e === 'person';
const TABLE = { voucher: sql.raw('vouchers'), account: sql.raw('accounts'), person: sql.raw('persons') } as const;
const WHAT = { voucher: 'Entry', account: 'Account', person: 'Party group / broker' } as const;

/** the entry / master must be of this user's business (the company signed in to and its branches) */
async function ownerOf(ctx: Ctx, entity: Entity, id: number, right: 'show' | 'delete' = 'show') {
  const r = (await ctx.db.execute<{ c: number; t: string | null; s: string | null }>(sql`select x.company_id as c,
      ${entity === 'voucher' ? sql`x.type::text` : sql`null`} as t, ${entity === 'voucher' ? sql`x.subtype` : sql`null`} as s
    from ${TABLE[entity]} x join companies k on k.id = x.company_id
    where x.id = ${id} and coalesce(k.master_company_id, k.id) = ${ctx.mcId}`)).rows[0];
  if (!r) throw notFound(WHAT[entity]);
  // an entry's documents follow the user's rights in that entry's form: Show to see and add them, Delete to remove
  // one (the old window asked for the form's Delete right before Remove)
  if (entity === 'voucher' && r.t) await assertRight(ctx, formOfDoc(r.t, r.s), right);
  return Number(r.c);
}

/** a name safe to keep and to send back: no folders, no control characters */
export function cleanName(n: string) {
  const base = path.basename(String(n || 'document').replace(/\\/g, '/')).replace(/[\u0000-\u001f"<>|:*?]/g, '').trim();
  return (base || 'document').slice(0, 180);
}

export async function list(ctx: Ctx, raw: { entity?: unknown; id?: unknown }) {
  if (!isEntity(raw.entity)) throw unprocessable('entity: voucher, account or person');
  const id = Number(raw.id);
  if (!Number.isInteger(id) || id <= 0) throw unprocessable('id');
  await ownerOf(ctx, raw.entity, id);
  return (await ctx.db.execute(sql`select a.id, a.file_name as "fileName", a.mime, a.size, a.note, a.created_at as "createdAt", u.name as "uploadedBy"
    from attachments a left join users u on u.id = a.created_by_id where a.entity = ${raw.entity} and a.entity_id = ${id} order by a.id`)).rows;
}

export async function add(ctx: Ctx, b: { entity: unknown; id: unknown; fileName: string; data: Buffer; note?: string | null }) {
  if (!WRITERS.includes(ctx.role)) throw forbidden('You cannot upload documents');
  if (!isEntity(b.entity)) throw unprocessable('entity: voucher, account or person');
  const id = Number(b.id);
  if (!Number.isInteger(id) || id <= 0) throw unprocessable('id');
  const companyId = await ownerOf(ctx, b.entity, id);
  const name = cleanName(b.fileName);
  const ext = (name.split('.').pop() || '').toLowerCase();
  const mime = KINDS[ext];
  if (!mime) throw unprocessable('Only PDF, pictures (JPG, PNG, WEBP), Excel, Word, CSV and text files can be uploaded');
  if (!b.data.length) throw unprocessable('The file is empty');
  if (b.data.length > MAX_BYTES) throw unprocessable('The file is larger than 15 MB');
  if (!MAGIC[ext](b.data)) throw unprocessable(`The file is not a real .${ext} file`);
  const rel = path.join(String(companyId), `${randomUUID()}.${ext}`);
  const full = path.join(config.uploadDir, rel);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, b.data, { flag: 'wx', mode: 0o640 });
  try {
    const r = (await ctx.db.execute<{ id: number }>(sql`insert into attachments (company_id, entity, entity_id, file_name, mime, size, path, note, created_by_id)
      values (${companyId}, ${b.entity}, ${id}, ${name}, ${mime}, ${b.data.length}, ${rel}, ${(b.note ?? '').trim().slice(0, 300) || null}, ${ctx.userId}) returning id`)).rows[0];
    return { id: Number(r.id), fileName: name, mime, size: b.data.length };
  } catch (e) {
    await rm(full, { force: true });
    throw e;
  }
}

/** the file to send, after checking it is of this user's business */
export async function file(ctx: Ctx, attId: number) {
  const r = (await ctx.db.execute<{ path: string; fileName: string; mime: string; entity: Entity; entityId: number }>(sql`select a.path, a.file_name as "fileName", a.mime, a.entity, a.entity_id as "entityId"
    from attachments a join companies k on k.id = a.company_id where a.id = ${attId} and coalesce(k.master_company_id, k.id) = ${ctx.mcId}`)).rows[0];
  if (!r) throw notFound('Document');
  const full = path.resolve(config.uploadDir, r.path);
  if (!full.startsWith(path.resolve(config.uploadDir) + path.sep)) throw notFound('Document');
  if (r.entity === 'voucher') await ownerOf(ctx, 'voucher', Number(r.entityId));
  return { full, fileName: r.fileName, mime: r.mime, entity: r.entity, entityId: Number(r.entityId) };
}

export async function remove(ctx: Ctx, attId: number) {
  if (!WRITERS.includes(ctx.role)) throw forbidden('You cannot remove documents');
  const f = await file(ctx, attId);
  await ownerOf(ctx, f.entity, f.entityId, 'delete');
  await ctx.db.execute(sql`delete from attachments where id = ${attId}`);
  await rm(f.full, { force: true });
  return { ok: true };
}
