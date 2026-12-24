/**
 * Master data: account groups, accounts (parties / ledgers), yarn items,
 * brands, transporters, vehicles, godowns, sales persons, cost centers, books.
 * One generic CRUD driven by a zod schema per master.
 */
import { and, asc, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import { enqueuePartyWelcome } from './whatsapp.js';
import { assertRight, MASTER_FORM } from './rights.js';
import type { PgTable } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import {
  accountGroups, accounts, auditLogs, books, brands, costCenters, godowns, itemGroups, items, lots, masterValues, persons, transporters, vehicles
} from '../db/schema.js';
import { conflict, notFound, unprocessable } from '../lib/errors.js';
import { r2 } from '../lib/money.js';
import { MASTER_WRITE, requireRole, SETUP_WRITE, type Ctx, type Role } from './context.js';

const s = (max = 160) => z.string().trim().max(max);
const optS = (max = 160) => s(max).optional().nullable().transform((v) => (v === '' ? null : v));
const optId = z.coerce.number().int().positive().optional().nullable();
const money = z.coerce.number().min(0);
const gstin = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'GSTIN format looks wrong (e.g. 24AABCK1234F1Z5)')
  .optional()
  .nullable()
  .or(z.literal('').transform(() => null));
const pan = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/, 'PAN format looks wrong (e.g. AABCK1234F)')
  .optional()
  .nullable()
  .or(z.literal('').transform(() => null));
const mobile = z
  .string()
  .trim()
  .regex(/^[0-9 +\-]{6,20}$/, 'Mobile number looks wrong')
  .optional()
  .nullable()
  .or(z.literal('').transform(() => null));
const email = z.string().trim().email().optional().nullable().or(z.literal('').transform(() => null));

export const groupSchema = z.object({
  name: s(120).min(1, 'Group name is required'),
  parentId: optId,
  nature: z.enum(['ASSET', 'LIABILITY', 'INCOME', 'EXPENSE']),
  billWise: z.boolean().optional(),
  creditControl: z.boolean().optional(),
  affectsGrossProfit: z.boolean().optional(),
  showInOutstanding: z.boolean().optional(),
  sortOrder: z.coerce.number().int().optional()
});

export const accountSchema = z.object({
  groupId: z.coerce.number().int().positive({ message: 'Choose a group' }),
  code: optS(30),
  name: s(160).min(1, 'Account name is required'),
  alias: optS(160),
  printName: optS(200),
  kind: z.enum(['CUSTOMER', 'SUPPLIER', 'BROKER', 'TRANSPORTER', 'BANK', 'CASH', 'TAX', 'SALES', 'PURCHASE', 'EXPENSE', 'INCOME', 'CAPITAL', 'LOAN', 'ASSET', 'OTHER']),
  partyGroupId: optId,
  gstType: z.enum(['REGULAR', 'COMPOSITION', 'UNREGISTERED', 'CONSUMER', 'SEZ', 'EXPORT']).optional(),
  gstin,
  pan,
  address1: optS(400),
  address2: optS(400),
  area: optS(80),
  city: optS(80),
  state: optS(60),
  stateCode: z.string().regex(/^[0-9]{2}$/).optional().nullable().or(z.literal('').transform(() => null)),
  pincode: z.string().regex(/^[0-9]{6}$/, 'Pincode must be 6 digits').optional().nullable().or(z.literal('').transform(() => null)),
  contactPerson: optS(120),
  mobile,
  phone: optS(30),
  email,
  creditLimit: money.optional(),
  creditDays: z.coerce.number().int().min(0).max(365).optional(),
  interestRate: z.coerce.number().min(0).max(60).optional(),
  brokerId: optId,
  brokerageRate: z.coerce.number().min(0).optional(),
  brokerageType: z.enum(['PER_KG', 'PERCENT']).optional(),
  transporterId: optId,
  salesPersonId: optId,
  collectionPersonId: optId,
  bankName: optS(120),
  bankAccountNo: optS(40),
  ifsc: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'IFSC looks wrong (e.g. HDFC0001234)').optional().nullable().or(z.literal('').transform(() => null)),
  openingBalance: money.optional(),
  openingType: z.enum(['DR', 'CR']).optional(),
  tdsApplicable: z.boolean().optional(),
  tdsRate: z.coerce.number().min(0).max(30).optional(),
  tcsApplicable: z.boolean().optional(),
  tcsRate: z.coerce.number().min(0).max(10).optional(),
  status: z.enum(['ACTIVE', 'ON_HOLD', 'BLOCKED', 'INACTIVE']).optional(),
  /** the old party type: Party, DelParty (Delivery Party Master), TranParty (Transport Master) */
  partyType: optS(20),
  notes: optS(2000),
  /** fields of the old software's party master that YarnFlow has no column for (P_LegName, P_LockDays …) */
  extra: z.record(z.string().max(40), z.string().max(400)).optional()
});

export const itemSchema = z.object({
  code: s(40).min(1, 'Item code is required'),
  name: s(160).min(1, 'Item name is required'),
  description: optS(240),
  type: z.enum(['FDY', 'POY', 'DTY', 'VISCOSE', 'NYLON', 'SPUN', 'COTTON', 'OTHER', 'SERVICE']).optional(),
  denier: optS(20),
  filament: optS(20),
  lustre: optS(10),
  brandId: optId,
  hsn: z.string().trim().regex(/^[0-9]{4,8}$/, 'HSN must be 4–8 digits'),
  gstRate: z.coerce.number().refine((v) => [0, 0.25, 3, 5, 12, 18, 28].includes(v), 'GST rate must be 0, 0.25, 3, 5, 12, 18 or 28'),
  unit: z.enum(['KG', 'PCS', 'MTR', 'BOX', 'NOS']).optional(),
  stdBoxKg: z.coerce.number().min(0).optional(),
  conesPerBox: z.coerce.number().int().min(0).optional(),
  rate: money.optional(),
  minStock: z.coerce.number().min(0).optional(),
  isGeneral: z.boolean().optional(),
  isActive: z.boolean().optional(),
  /** fields of the old software's item master that YarnFlow has no column for (I_ID, I_ISTOCK …) */
  extra: z.record(z.string().max(40), z.string().max(400)).optional()
});

export const brandSchema = z.object({ name: s(120).min(1), millAccountId: optId, location: optS(120), extra: z.record(z.string().max(40), z.string().max(400)).optional() });

export const transporterSchema = z.object({
  name: s(160).min(1, 'Transporter name is required'),
  transporterId: optS(20),
  gstin,
  contactPerson: optS(120),
  mobile,
  address: optS(400),
  city: optS(80),
  routes: optS(400),
  rateBasis: z.enum(['PER_KG', 'PER_BOX', 'PER_TRIP']).optional(),
  rate: money.optional(),
  accountId: optId,
  status: z.enum(['ACTIVE', 'ON_HOLD', 'BLOCKED', 'INACTIVE']).optional()
});

export const vehicleSchema = z.object({
  // as the old Vehical Master: the vehicle's name as written (most are numbers like GJ05AB1234, some are not)
  number: z.string().trim().toUpperCase().min(1, 'Vehical No is required').max(30),
  transporterId: optId,
  driverName: optS(120),
  driverMobile: mobile
});

export const godownSchema = z.object({ name: s(120).min(1), address: optS(400), city: optS(80), isDefault: z.boolean().optional(), isActive: z.boolean().optional(), extra: z.record(z.string().max(40), z.string().max(400)).optional() });
/** brokers, party groups, collection persons, sales persons (old BrokerMst) */
export const personSchema = z.preprocess(
  // older screens send "mobile" for a person's phone
  (v) => (v && typeof v === 'object' && 'mobile' in v && !('phone' in v) ? { ...(v as object), phone: (v as { mobile: unknown }).mobile } : v),
  z.object({
  role: z.enum(['PARTY_GROUP', 'BROKER', 'COLLECTOR', 'SALES_PERSON', 'GODOWN_PERSON']).optional(),
  code: optS(20),
  name: s(160).min(1),
  shortName: optS(60),
  phone: optS(60),
  email,
  address1: optS(400),
  address2: optS(400),
  city: optS(80),
  pan: optS(10),
  rate: z.coerce.number().min(0).optional().nullable(),
  creditLimit: z.coerce.number().min(0).optional().nullable(),
  creditDays: z.coerce.number().int().min(0).optional().nullable(),
  isBlocked: z.boolean().optional(),
  blockReason: optS(400),
  remark: optS(400),
  /** fields of the old software's broker / party group master with no column here (Brk_LockDays, Brk_ContactPerson …) */
  extra: z.record(z.string().max(40), z.string().max(400)).optional()
})) as unknown as z.ZodObject<z.ZodRawShape>;
/** person roles each person master shows / creates */
export const PERSON_ROLES: Record<string, string[]> = {
  persons: ['PARTY_GROUP', 'BROKER', 'COLLECTOR', 'SALES_PERSON', 'GODOWN_PERSON'],
  brokers: ['BROKER'],
  'party-groups': ['PARTY_GROUP'],
  'sales-persons': ['SALES_PERSON', 'COLLECTOR'],
  collectors: ['COLLECTOR'],
  salesmen: ['SALES_PERSON'],
  'company-godowns': ['GODOWN_PERSON']
};
export const costCenterSchema = z.object({ name: s(120).min(1), isDefault: z.boolean().optional(), extra: z.record(z.string().max(40), z.string().max(400)).optional() });
/** Item Group Master (old ItemGroupMst: group, CGST / SGST / IGST %, HSN, unit, main group, prefix, sale profit %) */
export const itemGroupSchema = z.object({ name: s(120).min(1, 'Item Group is required'), hsn: optS(20), gstRate: z.coerce.number().min(0).max(28).optional().nullable(), unit: optS(10), isService: z.boolean().optional(), extra: z.record(z.string().max(40), z.string().max(400)).optional() });
/** Lot Master (old LotMst) */
export const lotSchema = z.object({ number: s(60).min(1, 'Lot No is required'), itemId: optId, partyId: optId, brandId: optId, isActive: z.boolean().optional(), extra: z.record(z.string().max(40), z.string().max(400)).optional() });
/** the old software's small masters (Area, City, State, Country, Grade, Twist, Design, Item Main Group, Unit, Narration, TDS,
 *  Tax Slab, Branch, Merge, Item + Brand + Grade wise rate): name, code and the old form's other fields in extra */
const xval = z.union([z.string().max(400), z.number(), z.boolean(), z.null(), z.array(z.record(z.string().max(40), z.union([z.string().max(60), z.number(), z.null()]))).max(60)]);
export const valueSchema = z.object({ code: optS(40), name: s(240).min(1, 'Name is required'), isActive: z.boolean().optional(), extra: z.record(z.string().max(40), xval).optional() });
/** which kind of master_values row each slug is */
export const VALUE_KINDS: Record<string, string> = {
  areas: 'AREA', cities: 'CITY', states: 'STATE', countries: 'COUNTRY', grades: 'GRADE', twists: 'TWIST', designs: 'DESIGN', 'item-main-groups': 'IMAINGRP',
  units: 'UNIT', narrations: 'NARRATION', 'bank-names': 'BANKNAME', tds: 'TDS', 'tax-slabs': 'TAXSLAB', branches: 'BRANCH', merges: 'MERGE', 'item-rates': 'ITEM_RATE',
  currencies: 'CURRENCY', 'sale-policies': 'SALPOLICY'
};
const VALUE_LABELS: Record<string, string> = {
  areas: 'Area', cities: 'City', states: 'State', countries: 'Country', grades: 'Grade', twists: 'Twist', designs: 'Design', 'item-main-groups': 'Item main group',
  units: 'Unit', narrations: 'Narration', 'bank-names': 'Bank', tds: 'TDS / TCS', 'tax-slabs': 'Tax slab', branches: 'Branch', merges: 'Merge', 'item-rates': 'Item + brand + grade rate',
  currencies: 'Currency', 'sale-policies': 'Insurance policy'
};
export const bookSchema = z.object({
  voucherType: z.enum(['SALES_ORDER', 'PURCHASE_ORDER', 'DISPATCH_SCHEDULE', 'SALE_BILL', 'PURCHASE_BILL', 'SALE_RETURN', 'PURCHASE_RETURN', 'GENERAL_SALE', 'GENERAL_PURCHASE', 'GENERAL_SALE_RETURN', 'GENERAL_PURCHASE_RETURN', 'RECEIPT', 'PAYMENT', 'CONTRA', 'JOURNAL', 'DEBIT_NOTE', 'CREDIT_NOTE', 'STOCK_TRANSFER', 'OPENING_STOCK']),
  name: s(120).min(1),
  prefix: z.string().trim().min(1).max(12),
  padding: z.coerce.number().int().min(1).max(8).optional(),
  withFySuffix: z.boolean().optional(),
  postingAccountId: optId,
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional()
});

interface MasterDef {
  slug: string;
  label: string;
  table: PgTable & { id: never; companyId: never };
  schema: z.ZodObject<z.ZodRawShape>;
  write: Role[];
  search: string[];
  order: string;
  /** foreign keys inside the company that must exist */
  refs?: Record<string, PgTable>;
  /** kept per company (books), not shared by the group */
  perCompany?: boolean;
}

export const MASTERS: Record<string, MasterDef> = {
  groups: { slug: 'groups', label: 'Group', table: accountGroups as never, schema: groupSchema, write: SETUP_WRITE, search: ['name'], order: 'sortOrder', refs: { parentId: accountGroups } },
  accounts: { slug: 'accounts', label: 'Account', table: accounts as never, schema: accountSchema, write: MASTER_WRITE, search: ['name', 'alias', 'code', 'gstin', 'city', 'mobile'], order: 'name', refs: { groupId: accountGroups, partyGroupId: persons, brokerId: persons, transporterId: transporters, salesPersonId: persons, collectionPersonId: persons } },
  items: { slug: 'items', label: 'Yarn item', table: items as never, schema: itemSchema, write: MASTER_WRITE, search: ['name', 'code', 'description', 'denier', 'hsn'], order: 'code', refs: { brandId: brands } },
  brands: { slug: 'brands', label: 'Brand', table: brands as never, schema: brandSchema, write: MASTER_WRITE, search: ['name'], order: 'name', refs: { millAccountId: accounts } },
  transporters: { slug: 'transporters', label: 'Transporter', table: transporters as never, schema: transporterSchema, write: MASTER_WRITE, search: ['name', 'transporterId', 'city', 'routes', 'mobile'], order: 'name', refs: { accountId: accounts } },
  vehicles: { slug: 'vehicles', label: 'Vehicle', table: vehicles as never, schema: vehicleSchema, write: MASTER_WRITE, search: ['number', 'driverName'], order: 'number', refs: { transporterId: transporters } },
  godowns: { slug: 'godowns', label: 'Godown', table: godowns as never, schema: godownSchema, write: SETUP_WRITE, search: ['name', 'city'], order: 'name' },
  'persons': { slug: 'persons', label: 'Person', table: persons as never, schema: personSchema, write: MASTER_WRITE, search: ['name', 'code', 'phone', 'city'], order: 'name' },
  'brokers': { slug: 'brokers', label: 'Broker', table: persons as never, schema: personSchema, write: MASTER_WRITE, search: ['name', 'code', 'phone', 'city'], order: 'name' },
  'party-groups': { slug: 'party-groups', label: 'Party group', table: persons as never, schema: personSchema, write: MASTER_WRITE, search: ['name', 'code', 'phone', 'city'], order: 'name' },
  'sales-persons': { slug: 'sales-persons', label: 'Sales person', table: persons as never, schema: personSchema, write: MASTER_WRITE, search: ['name', 'code', 'phone', 'city'], order: 'name' },
  'collectors': { slug: 'collectors', label: 'Collection person', table: persons as never, schema: personSchema, write: MASTER_WRITE, search: ['name', 'code', 'phone', 'city'], order: 'name' },
  'cost-centers': { slug: 'cost-centers', label: 'Cost center', table: costCenters as never, schema: costCenterSchema, write: SETUP_WRITE, search: ['name'], order: 'name' },
  books: { slug: 'books', label: 'Book', table: books as never, schema: bookSchema, write: SETUP_WRITE, search: ['name', 'prefix'], order: 'name', refs: { postingAccountId: accounts }, perCompany: true },
  salesmen: { slug: 'salesmen', label: 'Sales person', table: persons as never, schema: personSchema, write: MASTER_WRITE, search: ['name', 'code', 'phone', 'city'], order: 'name' },
  'company-godowns': { slug: 'company-godowns', label: 'Company godown', table: persons as never, schema: personSchema, write: MASTER_WRITE, search: ['name', 'code', 'phone', 'city'], order: 'name' },
  'item-groups': { slug: 'item-groups', label: 'Item group', table: itemGroups as never, schema: itemGroupSchema, write: MASTER_WRITE, search: ['name', 'hsn'], order: 'name' },
  lots: { slug: 'lots', label: 'Lot', table: lots as never, schema: lotSchema, write: MASTER_WRITE, search: ['number'], order: 'number', refs: { itemId: items, partyId: accounts, brandId: brands } },
  ...Object.fromEntries(Object.keys(VALUE_KINDS).map((k) => [k, { slug: k, label: VALUE_LABELS[k], table: masterValues as never, schema: valueSchema as never, write: ['tds', 'tax-slabs', 'branches'].includes(k) ? SETUP_WRITE : MASTER_WRITE, search: ['name', 'code'], order: 'name' } as MasterDef]))
};
/** books are each company's own; every other master is shared by the companies of a group (the old software kept one master for all) */
const cid = (ctx: Ctx, def: MasterDef) => (def.perCompany ? ctx.companyId : ctx.mcId);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const col = (t: PgTable, k: string) => (t as any)[k];

async function checkRefs(ctx: Ctx, def: MasterDef, data: Record<string, unknown>) {
  for (const [k, table] of Object.entries(def.refs ?? {})) {
    const v = data[k];
    if (!v) continue;
    const rows = await ctx.db.select({ id: col(table, 'id') }).from(table).where(and(eq(col(table, 'id'), v), eq(col(table, 'companyId'), ctx.mcId)));
    if (!rows.length) throw unprocessable(`${k.replace(/Id$/, '')} not found`);
  }
}

async function audit(ctx: Ctx, entity: string, entityId: number, action: string, summary: string) {
  await ctx.db.insert(auditLogs).values({ companyId: ctx.companyId, userId: ctx.userId, entity, entityId, action, summary });
}

export async function listMaster(ctx: Ctx, def: MasterDef, q: { q?: string; kind?: string; partyType?: string; status?: string; blocked?: string; partyGroupId?: string; type?: string; groupId?: number; voucherType?: string; active?: string; page?: number; pageSize?: number }) {
  const t = def.table;
  const conds: (SQL | undefined)[] = [eq(col(t, 'companyId'), cid(ctx, def))];
  if (PERSON_ROLES[def.slug]) conds.push(inArray(persons.role, PERSON_ROLES[def.slug] as never));
  if (VALUE_KINDS[def.slug]) conds.push(eq(masterValues.kind, VALUE_KINDS[def.slug]));
  if (q.partyType && def.slug === 'accounts') conds.push(eq(accounts.partyType, q.partyType));
  if (q.partyGroupId && def.slug === 'accounts') conds.push(eq(accounts.partyGroupId, Number(q.partyGroupId)));
  if (q.status && def.slug === 'accounts') conds.push(inArray(accounts.status, q.status.split(',') as never));
  if (q.blocked && PERSON_ROLES[def.slug]) conds.push(eq(persons.isBlocked, q.blocked === '1' || q.blocked === 'true'));
  if (q.q) conds.push(or(...def.search.map((k) => ilike(col(t, k), '%' + q.q + '%'))));
  if (q.kind && def.slug === 'accounts') conds.push(inArray(accounts.kind, q.kind.split(',') as never));
  if (q.groupId && def.slug === 'accounts') conds.push(eq(accounts.groupId, Number(q.groupId)));
  if (q.type && def.slug === 'items') conds.push(eq(items.type, q.type as never));
  if (q.voucherType && def.slug === 'books') conds.push(eq(books.voucherType, q.voucherType as never));
  const pageSize = Math.min(Number(q.pageSize) || 500, 100000);
  const page = Math.max(Number(q.page) || 1, 1);
  const where = and(...conds);
  const data = await ctx.db.select().from(t).where(where).orderBy(asc(col(t, def.order)), asc(col(t, 'id'))).limit(pageSize).offset((page - 1) * pageSize);
  const [{ n }] = await ctx.db.select({ n: sql<number>`count(*)::int` }).from(t).where(where);
  if (def.slug === 'accounts') return { data: await decorateAccounts(ctx, data as (typeof accounts.$inferSelect)[]), total: n, page, pageSize };
  if (def.slug === 'items') return { data: await decorateItems(ctx, data as (typeof items.$inferSelect)[]), total: n, page, pageSize };
  if (def.slug === 'groups') return { data: await decorateGroups(ctx, data as (typeof accountGroups.$inferSelect)[]), total: n, page, pageSize };
  if (def.slug === 'transporters') return { data: await decorateTransporters(ctx, data as (typeof transporters.$inferSelect)[]), total: n, page, pageSize };
  return { data, total: n, page, pageSize };
}

/** add group name + closing balance */
async function decorateAccounts(ctx: Ctx, rows: (typeof accounts.$inferSelect)[]) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const bal = await ctx.db.execute<{ account_id: number; b: string }>(sql`
    select account_id, sum(debit - credit) as b from ledger_entries where company_id = ${ctx.companyId} and ledger_period = ${ctx.period} and account_id in ${sql.raw('(' + ids.join(',') + ')')} group by account_id`);
  const bm = new Map(bal.rows.map((r) => [Number(r.account_id), Number(r.b)]));
  const groups = await ctx.db.select({ id: accountGroups.id, name: accountGroups.name }).from(accountGroups).where(eq(accountGroups.companyId, ctx.mcId));
  const gm = new Map(groups.map((g) => [g.id, g.name]));
  return rows.map((r) => {
    const b = r2((r.openingType === 'DR' ? r.openingBalance : -r.openingBalance) + (bm.get(r.id) ?? 0));
    const { extra: _extra, ...rest } = r; // the old software's full record is shown on the account itself, not in lists
    const oldId = (_extra as Record<string, unknown> | null)?.P_Id; // the old software's party code (P_Id)
    // a blocked party carries its Block Party Master remark (who, when, why) into lists
    const x = (_extra ?? {}) as Record<string, unknown>;
    const blok = r.status === 'BLOCKED' ? Object.fromEntries(['Blok_Rmk', 'Blok_Type', 'Blok_Uname', 'Blok_UDatetime'].filter((k) => x[k] !== undefined).map((k) => [k, x[k]])) : null;
    // the old party list's columns that live only in the old record (Legal Name, Office No, Invoice Type, Pay Name …)
    const c = (x._contact ?? {}) as Record<string, unknown>;
    const s0 = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
    const cdt = s0(x.UCreateDt); const mon = /^\d{4}-\d{2}/.test(cdt) ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(cdt.slice(5, 7)) - 1] + '-' + cdt.slice(0, 4) : '';
    const old = { legName: s0(x.P_LegName), oTel: s0(c.P_OTel) || s0(r.phone), invType: s0(x.P_InvType), disPer: s0(x.P_DisPer), payName: s0(x.P_PayMentName), village: s0(x.P_Village), approved: s0(x.P_Approved),
      month: mon, othRmk: s0(x.P_OthRmk), branch: s0(x.P_BnkBraName), samaj: s0(x.P_Samaj), mtryCode: s0(x.P_MtryCode), lockDays: s0(x.P_LockDays), msme: s0(x.P_MSMENo), tan: s0(x.P_CSTNo), blockCode: s0(x.BlockCode), blokRmk: s0(x.Blok_Rmk) };
    return { ...rest, ...(blok ? { extra: blok } : {}), old, partyCode: oldId ? String(oldId) : r.code, groupName: gm.get(r.groupId) ?? null, balance: Math.abs(b), balanceType: b >= 0 ? 'DR' : 'CR', balanceSigned: b };
  });
}

async function decorateItems(ctx: Ctx, rows: (typeof items.$inferSelect)[]) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const st = await ctx.db.execute<{ item_id: number; q: string }>(sql`
    select item_id, sum(qty_in - qty_out) as q from stock_entries where company_id = ${ctx.companyId} and item_id in ${sql.raw('(' + ids.join(',') + ')')} group by item_id`);
  const sm = new Map(st.rows.map((r) => [Number(r.item_id), Number(r.q)]));
  const bs = await ctx.db.select().from(brands).where(eq(brands.companyId, ctx.mcId));
  const bm = new Map(bs.map((b) => [b.id, b.name]));
  return rows.map((r) => ({ ...r, brandName: r.brandId ? bm.get(r.brandId) ?? null : null, stockQty: sm.get(r.id) ?? 0 }));
}

async function decorateGroups(ctx: Ctx, rows: (typeof accountGroups.$inferSelect)[]) {
  const counts = await ctx.db.execute<{ group_id: number; n: string; b: string }>(sql`
    select a.group_id, count(*) as n,
      sum(case when a.opening_type = 'DR' then a.opening_balance else -a.opening_balance end
          + coalesce((select sum(debit - credit) from ledger_entries e where e.company_id = ${ctx.companyId} and e.ledger_period = ${ctx.period} and e.account_id = a.id), 0)) as b
    from accounts a where a.company_id = ${ctx.mcId} group by a.group_id`);
  const cm = new Map(counts.rows.map((r) => [Number(r.group_id), { n: Number(r.n), b: Number(r.b) }]));
  // roll up to parents
  const byId = new Map(rows.map((r) => [r.id, r]));
  const total = new Map<number, { n: number; b: number }>();
  for (const r of rows) {
    let cur: typeof r | undefined = r;
    const own = cm.get(r.id) ?? { n: 0, b: 0 };
    while (cur) {
      const t = total.get(cur.id) ?? { n: 0, b: 0 };
      total.set(cur.id, { n: t.n + own.n, b: t.b + own.b });
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
  }
  return rows.map((r) => {
    const t = total.get(r.id) ?? { n: 0, b: 0 };
    return { ...r, parentName: r.parentId ? byId.get(r.parentId)?.name ?? null : null, accountCount: t.n, balance: Math.abs(r2(t.b)), balanceType: t.b >= 0 ? 'DR' : 'CR', subGroupCount: rows.filter((x) => x.parentId === r.id).length };
  });
}

async function decorateTransporters(ctx: Ctx, rows: (typeof transporters.$inferSelect)[]) {
  if (!rows.length) return [];
  const st = await ctx.db.execute<{ transporter_id: number; transit: string; total: string }>(sql`
    select transporter_id, count(*) filter (where ewb_status in ('GENERATED','PARTB_PENDING')) as transit, count(*) as total
    from vouchers where company_id = ${ctx.companyId} and type = 'SALE_BILL' and transporter_id is not null group by transporter_id`);
  const m = new Map(st.rows.map((r) => [Number(r.transporter_id), { transit: Number(r.transit), total: Number(r.total) }]));
  return rows.map((r) => ({ ...r, inTransit: m.get(r.id)?.transit ?? 0, bills: m.get(r.id)?.total ?? 0 }));
}

export async function getMaster(ctx: Ctx, def: MasterDef, id: number) {
  const t = def.table;
  const [row] = await ctx.db.select().from(t).where(and(eq(col(t, 'id'), id), eq(col(t, 'companyId'), cid(ctx, def)), VALUE_KINDS[def.slug] ? eq(masterValues.kind, VALUE_KINDS[def.slug]) : undefined));
  if (!row) throw notFound(def.label);
  if (def.slug === 'accounts') return { ...(await decorateAccounts(ctx, [row as never]))[0], extra: (row as { extra: unknown }).extra ?? null };
  if (def.slug === 'items') return (await decorateItems(ctx, [row as never]))[0];
  return row;
}

async function uniqueCheck(ctx: Ctx, def: MasterDef, data: Record<string, unknown>, exceptId?: number) {
  const keys = def.slug === 'items' ? ['code'] : ['groups', 'accounts', 'brands', 'item-groups'].includes(def.slug) || (VALUE_KINDS[def.slug] && !['merges', 'item-rates', 'narrations'].includes(def.slug)) ? ['name'] : def.slug === 'vehicles' ? ['number'] : [];
  for (const k of keys) {
    if (!data[k]) continue;
    const t = def.table;
    const rows = await ctx.db.select({ id: col(t, 'id') }).from(t).where(and(eq(col(t, 'companyId'), cid(ctx, def)), VALUE_KINDS[def.slug] ? eq(masterValues.kind, VALUE_KINDS[def.slug]) : undefined, sql`lower(trim(${col(t, k)})) = lower(trim(${data[k] as string}))`));
    // as the old masters: "Name Already Exist"
    if (rows.some((r: { id: number }) => r.id !== exceptId)) throw conflict(`${def.label} ${k === 'name' ? 'name' : k} already exists`);
  }
}

/**
 * One number, one party group / one sales person: the apps sign a group (Customer app) or a sales person (Sales app)
 * in by its number, so a phone already saved on another party group, or on another sales person, is refused (a number
 * kept unchanged from the old software is not checked again on edit).
 */
async function groupPhoneCheck(ctx: Ctx, def: MasterDef, data: Record<string, unknown>, existing?: Record<string, unknown>) {
  if (!PERSON_ROLES[def.slug] || !data.phone) return;
  const role = (data.role ?? existing?.role ?? PERSON_ROLES[def.slug][0]) as string;
  if (role !== 'PARTY_GROUP' && role !== 'SALES_PERSON') return;
  if (existing && existing.phone === data.phone && existing.role === role) return;
  const what = role === 'PARTY_GROUP' ? 'party group' : 'sales person';
  const rows = (await ctx.db.execute<{ name: string; code: string | null; m: string[] }>(sql`
    select g.name, g.code, array(select x from unnest(mobiles_of(g.phone)) x where x = any(mobiles_of(${data.phone as string}))) as m
    from persons g where g.company_id = ${cid(ctx, def)} and g.role = ${role} and g.id <> ${(existing?.id as number) ?? 0}
      and mobiles_of(g.phone) && mobiles_of(${data.phone as string}) order by g.name limit 3`)).rows;
  if (rows.length) {
    const r = rows[0];
    throw conflict(`Mobile ${r.m[0]} is already saved on ${what} ${r.name}${r.code ? ` (${r.code})` : ''}. One number can belong to one ${what} only`);
  }
}

function deriveAccount(data: Record<string, unknown>) {
  // GSTIN → state code + PAN
  const g = data.gstin as string | null | undefined;
  if (g) {
    if (!data.stateCode) data.stateCode = g.slice(0, 2);
    if (!data.pan) data.pan = g.slice(2, 12);
  }
  return data;
}

export async function createMaster(ctx: Ctx, def: MasterDef, raw: unknown) {
  requireRole(ctx, def.write, `add a ${def.label.toLowerCase()}`);
  await assertRight(ctx, MASTER_FORM[def.slug], 'add');
  let data = def.schema.parse(raw) as Record<string, unknown>;
  if (def.slug === 'accounts') data = deriveAccount(data);
  await checkRefs(ctx, def, data);
  await uniqueCheck(ctx, def, data);
  await groupPhoneCheck(ctx, def, data);
  if (data.isDefault) await clearDefault(ctx, def, data);
  const [row] = await ctx.db.insert(def.table).values({ ...(PERSON_ROLES[def.slug] && !data.role ? { role: PERSON_ROLES[def.slug][0] } : {}), ...(VALUE_KINDS[def.slug] ? { kind: VALUE_KINDS[def.slug] } : {}), ...data, companyId: cid(ctx, def) } as never).returning();
  await audit(ctx, def.slug, (row as { id: number }).id, 'CREATE', `${def.label} ${(data.name ?? data.number ?? data.code) as string} created`);
  // old Party Master: a new party gets the welcome WhatsApp (template PARTY_MASTER)
  if (def.slug === 'accounts' && ['CUSTOMER', 'SUPPLIER'].includes(String(data.kind))) await enqueuePartyWelcome(ctx, (row as { id: number }).id);
  return getMaster(ctx, def, (row as { id: number }).id);
}

export async function updateMaster(ctx: Ctx, def: MasterDef, id: number, raw: unknown) {
  requireRole(ctx, def.write, `edit a ${def.label.toLowerCase()}`);
  await assertRight(ctx, MASTER_FORM[def.slug], 'edit');
  const existing = (await getMaster(ctx, def, id)) as Record<string, unknown>;
  // a schema wrapped in a pre-processing step (persons: "mobile" → phone) is made partial underneath it
  const sch = def.schema as unknown as { partial?: () => z.ZodTypeAny; _def: { schema: z.AnyZodObject; effect: { type: string; transform: (v: unknown, c: z.RefinementCtx) => unknown } } };
  const partial = sch.partial ? sch.partial() : z.preprocess(sch._def.effect.transform, sch._def.schema.partial());
  // a value kept from the old software (e.g. a pincode " 394221", an email "0", two mobiles "7777987460 / 8866660")
  // is not checked again when it is sent back unchanged; anything typed new is checked
  if (raw && typeof raw === 'object') {
    const r = { ...(raw as Record<string, unknown>) };
    for (const k of ['gstin', 'pan', 'pincode', 'ifsc', 'mobile', 'email', 'stateCode', 'hsn', 'phone', 'driverMobile']) {
      const was = existing[k];
      if (k in r && was !== null && was !== undefined && String(r[k] ?? '').trim().toUpperCase() === String(was).trim().toUpperCase()) delete r[k];
    }
    raw = r;
  }
  let data = partial.parse(raw) as Record<string, unknown>;
  if (def.slug === 'accounts') data = deriveAccount(data);
  if (existing.isSystem && ('nature' in data || 'groupId' in data || 'kind' in data)) {
    if ((data.nature && data.nature !== existing.nature) || (data.groupId && data.groupId !== existing.groupId) || (data.kind && data.kind !== existing.kind)) {
      throw conflict('System records are used by automatic postings; their group / type cannot change');
    }
  }
  if (def.slug === 'groups' && data.parentId === id) throw unprocessable('A group cannot be under itself');
  if (data.extra) {
    // the old record stays; values sent replace it, an empty value clears one
    const m: Record<string, unknown> = { ...((existing.extra as Record<string, unknown>) ?? {}), ...(data.extra as Record<string, unknown>) };
    for (const k of Object.keys(m)) if (m[k] === '') delete m[k];
    data.extra = m;
  }
  await checkRefs(ctx, def, data);
  await uniqueCheck(ctx, def, data, id);
  await groupPhoneCheck(ctx, def, data, existing);
  if (data.isDefault) await clearDefault(ctx, def, data);
  const t = def.table;
  await ctx.db.update(t).set({ ...data, updatedAt: new Date() } as never).where(and(eq(col(t, 'id'), id), eq(col(t, 'companyId'), cid(ctx, def))));
  await audit(ctx, def.slug, id, 'UPDATE', `${def.label} ${(existing.name ?? existing.number ?? existing.code) as string} updated`);
  return getMaster(ctx, def, id);
}

async function clearDefault(ctx: Ctx, def: MasterDef, data: Record<string, unknown>) {
  const t = def.table;
  const extra = def.slug === 'books' ? eq(books.voucherType, data.voucherType as never) : undefined;
  await ctx.db.update(t).set({ isDefault: false } as never).where(and(eq(col(t, 'companyId'), cid(ctx, def)), extra));
}

/** where each master is referenced — blocks deleting records in use */
const USAGE: Record<string, string[]> = {
  accounts: [
    'select 1 from vouchers where party_id = $1 or delivery_party_id = $1 or mill_id = $1 or bank_account_id = $1 or agent_id = $1',
    'select 1 from voucher_lines where account_id = $1',
    'select 1 from ledger_entries where account_id = $1'
  ],
  groups: ['select 1 from accounts where group_id = $1', 'select 1 from account_groups where parent_id = $1'],
  items: ['select 1 from voucher_lines where item_id = $1', 'select 1 from stock_entries where item_id = $1'],
  transporters: ['select 1 from vouchers where transporter_id = $1', 'select 1 from vehicles where transporter_id = $1'],
  godowns: ['select 1 from stock_entries where godown_id = $1', 'select 1 from vouchers where godown_id = $1 or to_godown_id = $1'],
  persons: ['select 1 from vouchers where sales_person_id = $1 or collection_person_id = $1 or broker_id = $1', 'select 1 from accounts where sales_person_id = $1 or collection_person_id = $1 or broker_id = $1 or party_group_id = $1'],
  'cost-centers': ['select 1 from vouchers where cost_center_id = $1'],
  books: ['select 1 from vouchers where book_id = $1'],
  brands: ['select 1 from items where brand_id = $1', 'select 1 from lots where brand_id = $1'],
  'item-groups': ['select 1 from items where group_id = $1'],
  lots: [],
  vehicles: []
};
/** the small masters are used by name (as the old software showed them): a name still on a party or a line stays */
const VALUE_USAGE: Record<string, (name: string, c: number) => SQL> = {
  areas: (n, c) => sql`select 1 from accounts where company_id = ${c} and lower(area) = lower(${n})`,
  cities: (n, c) => sql`select 1 from accounts where company_id = ${c} and lower(city) = lower(${n})`,
  states: (n, c) => sql`select 1 from accounts where company_id = ${c} and lower(state) = lower(${n})`,
  grades: (n, c) => sql`select 1 from voucher_lines l join vouchers v on v.id = l.voucher_id join companies co on co.id = v.company_id
                          where coalesce(co.master_company_id, co.id) = ${c} and lower(l.grade) = lower(${n})`,
  units: (n, c) => sql`select 1 from items where company_id = ${c} and lower(unit) = lower(${n})`
};

export async function deleteMaster(ctx: Ctx, def: MasterDef, id: number) {
  requireRole(ctx, def.write, `delete a ${def.label.toLowerCase()}`);
  await assertRight(ctx, MASTER_FORM[def.slug], 'delete');
  const existing = (await getMaster(ctx, def, id)) as Record<string, unknown>;
  if (existing.isSystem) throw conflict('System records cannot be deleted');
  for (const q of USAGE[PERSON_ROLES[def.slug] ? 'persons' : def.slug] ?? []) {
    const res = await ctx.db.execute(sql.raw(q.replace(/\$1/g, String(Number(id))) + ' limit 1'));
    if (res.rows.length) throw conflict(`${def.label} is in use and cannot be deleted — mark it inactive instead`);
  }
  if (VALUE_USAGE[def.slug] && existing.name) {
    const res = await ctx.db.execute(sql`${VALUE_USAGE[def.slug](String(existing.name), ctx.mcId)} limit 1`);
    if (res.rows.length) throw conflict(`${def.label} is in use and cannot be deleted — mark it inactive instead`);
  }
  const t = def.table;
  await ctx.db.delete(t).where(and(eq(col(t, 'id'), id), eq(col(t, 'companyId'), cid(ctx, def))));
  await audit(ctx, def.slug, id, 'DELETE', `${def.label} ${(existing.name ?? existing.number ?? existing.code) as string} deleted`);
  return { ok: true };
}

/**
 * Update Data To Selected Party (old FrmPartyMstDataUpdate): the fields filled are written to every selected party;
 * the others are left as they are. Logged per party as the old PartyMaster update.
 */
const BULK: Record<string, string> = {
  groupId: 'group_id', partyGroupId: 'party_group_id', brokerId: 'broker_id', collectionPersonId: 'collection_person_id', salesPersonId: 'sales_person_id',
  transporterId: 'transporter_id', area: 'area', city: 'city', state: 'state', stateCode: 'state_code', mobile: 'mobile'
};
export async function bulkUpdateAccounts(ctx: Ctx, raw: unknown) {
  requireRole(ctx, ['ADMIN', 'ACCOUNTANT'], 'update parties');
  await assertRight(ctx, 1, 'edit');
  const q = z.object({ ids: z.array(z.coerce.number().int().positive()).min(1, 'Select the parties').max(20000), set: z.record(z.string(), z.string().max(160)) }).parse(raw);
  const cols: SQL[] = [];
  const names: string[] = [];
  for (const [k, v] of Object.entries(q.set)) {
    const val = v.trim(); if (!val) continue;
    if (k === 'x:P_Country') { cols.push(sql`extra = coalesce(extra, '{}'::jsonb) || jsonb_build_object('P_Country', ${val}::text)`); names.push('Country'); continue; }
    const c = BULK[k]; if (!c) throw unprocessable(`${k} can not be updated here`);
    if (c.endsWith('_id')) { const n = Number(val); if (!Number.isInteger(n) || n <= 0) throw unprocessable(`${k} is not valid`); cols.push(sql`${sql.raw(c)} = ${n}`); }
    else if (c === 'state_code') { if (!/^[0-9]{2}$/.test(val)) throw unprocessable('GST State code must be 2 digits'); cols.push(sql`state_code = ${val}`); }
    else if (c === 'mobile') { if (!/^[0-9 +\-]{6,20}$/.test(val)) throw unprocessable('Mobile number looks wrong'); cols.push(sql`mobile = ${val}`); }
    else cols.push(sql`${sql.raw(c)} = ${val}`);
    names.push(k);
  }
  if (!cols.length) throw unprocessable('Fill at least one field');
  const r = await ctx.db.execute<{ id: number; name: string }>(sql`update accounts set ${sql.join(cols, sql`, `)}, updated_at = now()
    where company_id = ${ctx.mcId} and id in (${sql.join(q.ids.map((i) => sql`${i}`), sql`, `)}) returning id, name`);
  for (const a of r.rows) await audit(ctx, 'accounts', Number(a.id), 'UPDATE', `Party ${a.name} updated (Update Data To Selected Party: ${names.join(', ')})`);
  return { updated: r.rows.length };
}
