/**
 * All REST routes (prefix /api). See docs/API.md for the full reference.
 */
import { assertRight, formOfDoc } from '../services/rights.js';
import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { RouteKit } from '../app.js';
import {
  accounts, approvalLogs, auditLogs, books, brands, costCenters, godowns, items, persons, transporters, users, vehicles, vouchers
} from '../db/schema.js';
import { badRequest, notFound } from '../lib/errors.js';
import * as admin from '../services/admin.js';
import { requireRole } from '../services/context.js';
import * as bankreco from '../services/bankreco.js';
import * as tranLock from '../services/transactionLock.js';
import * as yearEnd from '../services/yearEnd.js';
import * as adjustModule from '../services/adjustModule.js';
import * as orderUpdate from '../services/orderUpdate.js';
import * as orderDelivery from '../services/orderDelivery.js';
import * as rights from '../services/rights.js';
import * as bankPrints from '../services/bankPrints.js';
import * as importBills from '../services/importBills.js';
import * as docs from '../services/documents.js';
import * as attachments from '../services/attachments.js';
import { readFile } from 'node:fs/promises';
import { SHARED_BOOK_TYPES, usableBooks } from '../services/setup.js';
import * as openings from '../services/openings.js';
import * as eway from '../services/eway.js';
import * as ewaymulti from '../services/ewaymulti.js';
import * as autoDn from '../services/autoDebitNote.js';
import * as pendAdj from '../services/pendingAdjust.js';
import * as payFl from '../services/paymentFollowup.js';
import * as ledRep from '../services/ledgerReports.js';
import * as regs from '../services/registers.js';
import * as finalRep from '../services/finalReports.js';
import { printData } from '../services/print.js';
import * as oldrep from '../services/oldreports.js';
import { outstandingFilters, outstandingPrint } from '../services/outstandingPrint.js';
import * as savedq from '../services/savedQueries.js';
import * as trading from '../services/trading.js';
import { MASTERS, createMaster, deleteMaster, getMaster, listMaster, updateMaster, bulkUpdateAccounts } from '../services/masters.js';
import * as schedule from '../services/schedule.js';
import * as rep from '../services/reports.js';
import * as assistant from '../services/assistant.js';
import * as tables from '../services/tables.js';
import * as an from '../services/analysis.js';
import * as wa from '../services/whatsapp.js';
import * as wac from '../services/waCloud.js';
import * as mail from '../services/email.js';
import * as share from '../services/share.js';
import { mastersVersion, memo } from '../lib/cache.js';
import type { Ctx } from '../services/context.js';
import { BILL_TYPES, BY_SLUG, TYPES, type VoucherType } from '../services/types.js';

type Q = Record<string, string | undefined>;
const q = (req: FastifyRequest) => req.query as Q;
const p = (req: FastifyRequest) => req.params as Record<string, string>;
const idParam = (req: FastifyRequest) => {
  const id = Number(p(req).id);
  if (!Number.isInteger(id) || id <= 0) throw badRequest('Invalid id');
  return id;
};
const typeOf = (req: FastifyRequest) => {
  const def = BY_SLUG[p(req).slug];
  if (!def) throw notFound(`Document type "${p(req).slug}"`);
  return def;
};
const masterOf = (req: FastifyRequest) => {
  const def = MASTERS[p(req).slug];
  if (!def) throw notFound(`Master "${p(req).slug}"`);
  return def;
};

export async function registerRoutes(app: FastifyInstance, kit: RouteKit) {
  const { db, authenticate, read, write, scope } = kit;

  /* ------------------------------------------------------------- auth */
  app.post('/api/auth/login', async (req) => {
    const u = await admin.verifyLogin(db, req.body, req.ip);
    const token = app.jwt.sign({ sub: u.id, role: u.role });
    return { token, user: await admin.profile(db, u.id) };
  });
  app.get('/api/auth/me', async (req) => {
    await authenticate(req);
    return admin.profile(db, req.auth!.userId);
  });
  app.post('/api/auth/change-password', async (req) => {
    await authenticate(req);
    return admin.changePassword(db, req.auth!.userId, req.body);
  });

  /* ------------------------------------------------- companies & years */
  app.get('/api/companies', async (req) => {
    await authenticate(req);
    return admin.accessibleCompanies(db, req.auth!.userId);
  });
  app.post('/api/companies', async (req, reply) => {
    await authenticate(req);
    const c = await db.transaction((tx) => admin.addCompany(tx, req.auth!.userId, req.auth!.role, req.body));
    reply.status(201);
    return c;
  });
  app.get('/api/company', read((ctx) => admin.getCompany(ctx)));
  app.patch('/api/company', write((ctx, req) => admin.updateCompany(ctx, req.body)));
  app.post('/api/company/financial-years', write((ctx, req) => admin.addFinancialYear(ctx, req.body), 201));
  app.patch('/api/company/financial-years/:id', write((ctx, req) => admin.setFyLock(ctx, idParam(req), z.object({ isLocked: z.boolean() }).parse(req.body).isLocked)));

  /* ------------------------------------------------------------- users */
  app.get('/api/users', read((ctx) => admin.listUsers(ctx)));
  app.post('/api/users', write((ctx, req) => admin.createUser(ctx, req.body), 201));
  app.get('/api/users/:id/rights', read((ctx, req) => rights.userRights(ctx, idParam(req))));
  app.put('/api/users/:id/rights', write((ctx, req) => rights.saveUserRights(ctx, idParam(req), req.body)));
  app.patch('/api/users/:id', write((ctx, req) => admin.updateUser(ctx, idParam(req), req.body)));

  /* ----------------------------------------------------------- masters */
  /** how many records each master holds (the Masters page) — one query */
  app.get('/api/masters-summary', read(async (ctx) => {
    const m = ctx.mcId;
    const r = await ctx.db.execute<Record<string, string>>(sql`select
      (select count(*) from accounts where company_id = ${m} and coalesce(party_type, 'Party') = 'Party' and kind in ('CUSTOMER', 'SUPPLIER')) as party,
      (select count(*) from accounts where company_id = ${m} and party_type = 'DelParty') as delparty,
      (select count(*) from transporters where company_id = ${m}) as transport,
      (select count(*) from account_groups where company_id = ${m}) as groups,
      (select count(*) from persons where company_id = ${m} and role = 'BROKER') as brokers,
      (select count(*) from persons where company_id = ${m} and role = 'PARTY_GROUP') as party_groups,
      (select count(*) from persons where company_id = ${m} and role = 'COLLECTOR') as collectors,
      (select count(*) from persons where company_id = ${m} and role = 'SALES_PERSON') as salesmen,
      (select count(*) from persons where company_id = ${m} and role = 'GODOWN_PERSON') as company_godowns,
      (select count(*) from accounts where company_id = ${m} and status = 'BLOCKED') + (select count(*) from persons where company_id = ${m} and role = 'PARTY_GROUP' and is_blocked) as block,
      (select count(distinct e.account_id) from ledger_entries e join vouchers v on v.id = e.voucher_id where v.type = 'OPENING_BALANCE' and v.company_id = ${ctx.companyId} and e.ledger_period = ${ctx.period}) as opening,
      (select count(*) from vehicles where company_id = ${m}) as vehicles,
      (select count(*) from accounts a join account_groups g on g.id = a.group_id where a.company_id = ${m} and a.kind = 'CAPITAL' and a.status <> 'INACTIVE' and upper(g.name) in ('CAPITAL ACCOUNT', 'RESERVES & SURPLUS')) as partner_ratio,
      (select count(*) from items where company_id = ${m}) as items,
      (select count(*) from item_groups where company_id = ${m}) as item_groups,
      (select count(*) from brands where company_id = ${m}) as brands,
      (select count(*) from cost_centers where company_id = ${m}) as cost_centers,
      (select count(*) from books where company_id = ${ctx.companyId}) as books,
      (select count(*) from godowns where company_id = ${m}) as godowns,
      (select count(*) from lots where company_id = ${m}) as lots`);
    const kinds = await ctx.db.execute<{ kind: string; n: string }>(sql`select kind, count(*) as n from master_values where company_id = ${m} group by kind`);
    const K: Record<string, string> = { AREA: 'areas', CITY: 'cities', STATE: 'states', COUNTRY: 'countries', GRADE: 'grades', TWIST: 'twists', DESIGN: 'designs', IMAINGRP: 'item-main-groups', UNIT: 'units', NARRATION: 'narrations', BANKNAME: 'bank-names', CURRENCY: 'currencies', SALPOLICY: 'sale-policies', TDS: 'tds', TAXSLAB: 'tax-slabs', BRANCH: 'branches', MERGE: 'merges', ITEM_RATE: 'item-rates' };
    const out: Record<string, number> = {};
    Object.entries(r.rows[0] ?? {}).forEach(([k, v]) => { out[k.replace(/_/g, '-')] = Number(v) || 0; });
    Object.values(K).forEach((k) => { out[k] = 0; });
    kinds.rows.forEach((x) => { if (K[x.kind]) out[K[x.kind]] = Number(x.n) || 0; });
    return out;
  }));

  /* old Opening Master (party opening balances of this company) and Proprietor / Partner Ratio Master */
  app.get('/api/opening-master', read((ctx, req) => openings.listOpenings(ctx, q(req) as never)));
  app.put('/api/opening-master/:id', write((ctx, req) => openings.setOpening(ctx, idParam(req), req.body)));
  app.get('/api/partner-ratios', read((ctx) => openings.listPartnerRatios(ctx)));
  app.get('/api/item-opening-master', read((ctx) => openings.listItemOpenings(ctx)));
  app.put('/api/item-opening-master', write((ctx, req) => openings.setItemOpenings(ctx, req.body)));
  app.put('/api/partner-ratios', write((ctx, req) => openings.setPartnerRatios(ctx, req.body)));
  app.post('/api/masters/accounts/bulk-update', write((ctx, req) => bulkUpdateAccounts(ctx, req.body)));
  app.get('/api/masters/:slug', read((ctx, req) => listMaster(ctx, masterOf(req), q(req) as never)));
  app.get('/api/masters/:slug/:id', read((ctx, req) => getMaster(ctx, masterOf(req), idParam(req))));
  app.post('/api/masters/:slug', write((ctx, req) => createMaster(ctx, masterOf(req), req.body), 201));
  app.patch('/api/masters/:slug/:id', write((ctx, req) => updateMaster(ctx, masterOf(req), idParam(req), req.body)));
  app.delete('/api/masters/:slug/:id', write((ctx, req) => deleteMaster(ctx, masterOf(req), idParam(req))));

  /**
   * Everything the entry forms need for their dropdowns, in one call.
   * compact=1 (what the app uses): masters only, built once per master version and sent with an ETag, so a
   * browser that already has this version gets a 304 instead of ~1.4 MB again. Balances change with every
   * document, so they come separately from /api/lookups/balances.
   */
  // documents kept against an entry or a master (the old File Upload)
  app.get('/api/attachments', read((ctx, req) => attachments.list(ctx, q(req) as { entity?: string; id?: string })));
  app.post('/api/attachments', async (req, reply) => {
    const ctx: Ctx = { ...(await scope(req)), db };
    const part = await req.file();
    if (!part) throw badRequest('Choose a file to upload');
    const data = await part.toBuffer().catch((e: { code?: string }) => {
      if (e?.code === 'FST_REQ_FILE_TOO_LARGE') throw badRequest('The file is larger than 15 MB');
      throw e;
    });
    const f = part.fields as Record<string, { value?: unknown } | undefined>;
    const r = await attachments.add(ctx, { entity: f.entity?.value, id: f.id?.value, note: (f.note?.value as string) ?? null, fileName: part.filename, data });
    reply.status(201);
    return r;
  });
  app.get('/api/attachments/:id/file', async (req, reply) => {
    const ctx: Ctx = { ...(await scope(req)), db };
    const f = await attachments.file(ctx, idParam(req));
    const body = await readFile(f.full).catch(() => { throw notFound('The file of this document'); });
    // shown in the browser when it can be (PDF, pictures), else saved; the name kept as uploaded
    const inline = /^(application\/pdf|image\/)/.test(f.mime);
    reply.header('content-type', f.mime).header('x-content-type-options', 'nosniff')
      .header('content-disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.fileName)}`);
    return reply.send(body);
  });
  app.delete('/api/attachments/:id', write((ctx, req) => attachments.remove(ctx, idParam(req))));

  app.get('/api/lookups', async (req, reply) => {
    const ctx: Ctx = { ...(await scope(req)), db };
    if ((req.query as Record<string, string>).compact !== '1') {
      return memo(`lookups|${ctx.mcId}|${ctx.companyId}|${ctx.period}|false`, 600_000, () => lookupsNow(ctx, false));
    }
    const ver = mastersVersion();
    const tag = `"m${ver}-${ctx.mcId}-${ctx.companyId}"`;
    reply.header('Cache-Control', 'private, no-cache');
    reply.header('ETag', tag);
    // proxies that compress may mark the tag weak or add a suffix, so compare on the version itself
    if (String(req.headers['if-none-match'] ?? '').includes(tag.slice(1, -1))) return reply.status(304).send();
    const out = await memo(`masters|${ctx.mcId}|${ctx.companyId}`, 24 * 3_600_000, () => lookupsNow(ctx, true), { masters: true });
    return { ...out, ver };
  });
  /** closing balance (Dr +) of every account in the selected company and ledger period: { ids, b } */
  app.get('/api/lookups/balances', read((ctx) => memo(`balances|${ctx.companyId}|${ctx.period}`, 600_000, async () => {
    const r = await db.execute<{ id: number; b: string }>(sql`
      select account_id as id, round(sum(debit - credit), 2) as b from ledger_entries
      where company_id = ${ctx.companyId} and ledger_period = ${ctx.period} group by account_id having sum(debit - credit) <> 0`);
    return { ids: r.rows.map((x) => Number(x.id)), b: r.rows.map((x) => Number(x.b)) };
  })));
  async function lookupsNow(ctx: Ctx, compact: boolean) {
    const c = ctx.mcId; // masters are shared by the companies of one business
    const acc = await db
      .select({ id: accounts.id, code: sql<string>`coalesce(${accounts.extra}->>'P_Id', ${accounts.code})`, name: accounts.name, kind: accounts.kind, city: accounts.city, area: accounts.area, address1: accounts.address1, mobile: accounts.mobile, contactPerson: accounts.contactPerson, gstin: accounts.gstin, pan: accounts.pan, stateCode: accounts.stateCode, creditDays: accounts.creditDays, creditLimit: accounts.creditLimit, brokerId: accounts.brokerId, brokerageRate: accounts.brokerageRate, brokerageType: accounts.brokerageType, transporterId: accounts.transporterId, salesPersonId: accounts.salesPersonId, collectionPersonId: accounts.collectionPersonId, partyGroupId: accounts.partyGroupId, status: accounts.status, groupId: accounts.groupId, tdsApplicable: accounts.tdsApplicable, tdsRate: accounts.tdsRate, tcsApplicable: accounts.tcsApplicable, tcsRate: accounts.tcsRate, partyType: accounts.partyType,
        // old PartyMst P_InvType / P_DorC: the accounts of the Bill Adjustment's Add/Less panel and their D / C side
        invType: sql<string | null>`nullif(${accounts.extra}->>'P_InvType', '')`, dorc: sql<string | null>`nullif(${accounts.extra}->>'P_DorC', '')`,
        // the supplier's brand (old PartyMst P_Brand): an order line of a trading order takes it
        pBrand: sql<string | null>`nullif(${accounts.extra}->>'P_Brand', '0')` })
      .from(accounts)
      .where(and(eq(accounts.companyId, c), ne(accounts.status, 'INACTIVE')))
      .orderBy(asc(accounts.name));
    // closing balance (Dr +) of every account in the selected company and ledger period, in one query
    // (the compact answer has no balances: they come from /api/lookups/balances)
    const bal = compact ? { rows: [] as { id: number; b: string }[] } : await db.execute<{ id: number; b: string }>(sql`
      select account_id as id, sum(debit - credit) as b from ledger_entries
      where company_id = ${ctx.companyId} and ledger_period = ${ctx.period} group by account_id`);
    const bm = new Map(bal.rows.map((r) => [Number(r.id), Number(r.b)]));
    const pgNames = new Map((await db.select({ id: persons.id, name: persons.name }).from(persons).where(and(eq(persons.companyId, c), eq(persons.role, 'PARTY_GROUP')))).map((p) => [p.id, p.name]));
    const company = (await db.execute(sql`select state_code as "stateCode" from companies where id = ${ctx.companyId}`)).rows[0];
    // the supplier's brand: matched here against the brand list (a sub-query per account took ~10 s on 26k accounts)
    const brandOf = new Map((await db.execute<{ id: number; lc: string }>(sql`select min(id) as id, legacy_code as lc from brands where company_id = ${c} and legacy_code is not null group by legacy_code`)).rows.map((r) => [String(r.lc), Number(r.id)]));
    const accR = acc.map(({ pBrand, ...a }) => ({ ...a, brandId: pBrand ? brandOf.get(pBrand) ?? null : null, balance: Math.round(((bm.get(a.id) ?? 0) + 0) * 100) / 100, partyGroupName: a.partyGroupId ? pgNames.get(a.partyGroupId) ?? null : null }));
    const by = (...k: string[]) => accR.filter((a) => k.includes(a.kind));
    // timestamps and the raw old-software fields (extra) are not used by any dropdown: leave them out
    const strip = <T extends Record<string, unknown>>(rows: T[]) => rows.map(({ createdAt, updatedAt, extra, ...r }) => r);
    if (compact) {
      // every account once, as columns + rows (each field name sent once). The extra columns are the ones the
      // old software's party lists showed: office address, office no., email, PAN, state, group, company.
      // the old data has placeholders ('0', ',', '-'): anything without a letter or digit is empty
      const clean = (x: unknown) => sql`(case when trim(${x}) ~ '[[:alnum:]]' and trim(${x}) <> '0' then trim(${x}) end)`;
      const more = await db.execute<Record<string, unknown>>(sql`
        select a.id, nullif(${clean(sql`a.extra->'_contact'->>'P_OAdd'`)}, trim(a.address1)) as "oAddress", ${clean(sql`a.extra->'_contact'->>'P_OTel'`)} as "officeNo",
               coalesce(${clean(sql`a.extra->'_contact'->>'P_OMobile'`)}, ${clean(sql`a.extra->>'P_OMobile'`)}) as "oMobile",
               coalesce(${clean(sql`a.email`)}, ${clean(sql`a.extra->'_contact'->>'P_Email'`)}) as email, ${clean(sql`a.pan`)} as pan,
               a.state, g.name as "groupName", co.name as "companyName"
        from accounts a join account_groups g on g.id = a.group_id
        left join companies co on co.legacy_code = a.extra->>'ComCode'
        where a.company_id = ${c} and a.status <> 'INACTIVE'`);
      const mm = new Map(more.rows.map((r) => [Number(r.id), r]));
      // office address only where it differs from address1; party group name comes from partyGroups on the client
      const rows = accR.map(({ balance, partyGroupName, ...a }) => ({ ...a, ...mm.get(a.id), id: a.id }));
      const cols = Object.keys(rows[0] ?? {});
      return {
        ledgers: { cols, rows: rows.map((r) => cols.map((k) => (r as Record<string, unknown>)[k] ?? null)) },
        companyStateCode: company?.stateCode ?? '24',
        transporters: strip(await db.select().from(transporters).where(and(eq(transporters.companyId, c), ne(transporters.status, 'INACTIVE'))).orderBy(asc(transporters.name))),
        vehicles: strip(await db.select().from(vehicles).where(eq(vehicles.companyId, c)).orderBy(asc(vehicles.number))),
        items: itemRows(await db.select().from(items).where(and(eq(items.companyId, c), eq(items.isActive, true))).orderBy(asc(items.name))),
        brands: brandRows(await db.select().from(brands).where(eq(brands.companyId, c)).orderBy(asc(brands.name))),
        godowns: strip(await db.select().from(godowns).where(and(eq(godowns.companyId, c), eq(godowns.isActive, true))).orderBy(asc(godowns.name))),
        persons: strip(await db.select().from(persons).where(and(eq(persons.companyId, c), inArray(persons.role, ['COLLECTOR', 'SALES_PERSON', 'BROKER', 'GODOWN_PERSON']))).orderBy(asc(persons.name))),
        partyGroups: await db.select({ id: persons.id, name: persons.name, code: persons.code }).from(persons).where(and(eq(persons.companyId, c), eq(persons.role, 'PARTY_GROUP'))).orderBy(asc(persons.name)),
        costCenters: strip(await db.select().from(costCenters).where(eq(costCenters.companyId, c)).orderBy(asc(costCenters.name))),
        books: await bookRowsOf(ctx),
        ...(await oldLists(c))
      };
    }
    return {
      customers: by('CUSTOMER'),
      suppliers: by('SUPPLIER'),
      brokerAccounts: by('BROKER'),
      /** trading parties: every account that is not a book / bank / cash / tax ledger */
      parties: accR.filter((a) => !['BANK', 'CASH', 'TAX', 'SALES', 'PURCHASE'].includes(a.kind)),
      banks: by('BANK', 'CASH'),
      ledgers: accR,
      companyStateCode: company?.stateCode ?? '24',
      transporters: await db.select().from(transporters).where(and(eq(transporters.companyId, c), ne(transporters.status, 'INACTIVE'))).orderBy(asc(transporters.name)),
      vehicles: await db.select().from(vehicles).where(eq(vehicles.companyId, c)).orderBy(asc(vehicles.number)),
      items: itemRows(await db.select().from(items).where(and(eq(items.companyId, c), eq(items.isActive, true))).orderBy(asc(items.name))),
      brands: brandRows(await db.select().from(brands).where(eq(brands.companyId, c)).orderBy(asc(brands.name))),
      godowns: await db.select().from(godowns).where(and(eq(godowns.companyId, c), eq(godowns.isActive, true))).orderBy(asc(godowns.name)),
      collectionPersons: await db.select().from(persons).where(and(eq(persons.companyId, c), inArray(persons.role, ['COLLECTOR', 'SALES_PERSON']))).orderBy(asc(persons.name)),
      /** the old sale bill's Godown (BrokerMst of type GODOWN: the transport godown the goods go from) */
      godownPersons: await db.select({ id: persons.id, name: persons.name, code: persons.code }).from(persons).where(and(eq(persons.companyId, c), eq(persons.role, 'GODOWN_PERSON'))).orderBy(asc(persons.name)),
      salesPersons: await db.select().from(persons).where(and(eq(persons.companyId, c), inArray(persons.role, ['SALES_PERSON', 'COLLECTOR']))).orderBy(asc(persons.name)),
      brokers: await db.select().from(persons).where(and(eq(persons.companyId, c), eq(persons.role, 'BROKER'), eq(persons.isBlocked, false))).orderBy(asc(persons.name)),
      partyGroups: await db.select({ id: persons.id, name: persons.name, code: persons.code }).from(persons).where(and(eq(persons.companyId, c), eq(persons.role, 'PARTY_GROUP'))).orderBy(asc(persons.name)),
      costCenters: await db.select().from(costCenters).where(eq(costCenters.companyId, c)).orderBy(asc(costCenters.name)),
      books: await bookRowsOf(ctx),
      ...(await oldLists(c))
    };
  }

  /** items without their raw old-software fields, with the ones the old item list showed: the old item id (I_ID, the
   *  list's Code), purchase rate and sale rate (I_PRate / I_SRate — a new order line starts at the sale rate) */
  function itemRows(rows: (typeof items.$inferSelect)[]) {
    return rows.map(({ createdAt, updatedAt, extra, ...i }) => {
      const x = (extra ?? {}) as Record<string, unknown>;
      return { ...i, oldId: x.I_ID == null ? null : String(x.I_ID), pRate: Number(x.I_PRate) || 0, sRate: Number(x.I_SRate) || 0 };
    });
  }

  /** brands without their raw old-software fields, with the old Desc_TotWstPerc — the brand's credit days, which a
   *  sales order takes when old validation rule 223 (Sale Order Cr Days Should Come From Brand) is on */
  function brandRows(rows: (typeof brands.$inferSelect)[]) {
    return rows.map(({ createdAt, updatedAt, extra, ...b }) => ({ ...b, creditDays: Number((extra as Record<string, unknown> | null)?.Desc_TotWstPerc) || 0 }));
  }

  /** books without their raw old-software fields, plus the one setting the entry screens follow: the rate
   *  includes GST (old BookMst Bok_SaleRateExReq — the order form then takes the tax out of qty × rate) */
  /** the books of the company, with each bank book's bank account (old BookMst Bok_BankAccount, the bank's old party code) */
  async function bookRowsOf(ctx: Ctx) {
    const rows = await db.select().from(books).where(and(usableBooks(ctx.companyId, ctx.mcId), eq(books.isActive, true))).orderBy(asc(books.name));
    const codes = [...new Set(rows.map((b) => String(((b.extra ?? {}) as Record<string, unknown>).Bok_BankAccount ?? '').trim()).filter(Boolean))];
    const acc = codes.length ? await db.select({ id: accounts.id, code: accounts.legacyCode }).from(accounts).where(and(eq(accounts.companyId, ctx.mcId), inArray(accounts.legacyCode, codes))) : [];
    const byCode = new Map(acc.map((a) => [String(a.code), a.id]));
    return bookRows(rows).map((b) => {
      const code = String(((rows.find((r) => r.id === b.id)?.extra ?? {}) as Record<string, unknown>).Bok_BankAccount ?? '').trim();
      return { ...b, bankAccountId: byCode.get(code) ?? null };
    });
  }
  function bookRows(rows: (typeof books.$inferSelect)[]) {
    return rows.map(({ createdAt, updatedAt, extra, ...b }) => {
      const x = (extra ?? {}) as Record<string, unknown>;
      // … and for a dispatch schedule book, the sale book its sale bills are made in (old Bok_DispBaseSale_SlBkCode)
      const on = (v: unknown) => ['1', 'true', 'True'].includes(String(v ?? ''));
      const ints = (v: unknown) => (Array.isArray(v) ? v.map(Number).filter((n) => Number.isInteger(n) && n > 0) : []);
      return { ...b, rateInclTax: on(x.Bok_SaleRateExReq), autoSaleBookId: x.autoSaleBill === true ? Number(x.autoSaleBookId) || null : null, tdsRate: docs.tdsRateOfBook(x),
        // the account groups / item groups whose parties / items this book's entries list (old BookSubMst ACCOUNTGP / ITEMGROUP; none = all)
        accountGroups: ints(x.accountGroups), itemGroups: ints(x.itemGroups),
        // the book's cost center (old Bok_CostCenter, the old code of a cost center): an order in this book is made in it
        costCenterCode: String(x.Bok_CostCenter ?? '').split(',').map((t) => t.trim()).find((t) => t && t !== '0') ?? null,
        // old Bok_VatFlg: off, the order form shows no tax summary / net VAT / excise and the tax columns only once the party is known
        taxFlag: x.Bok_VatFlg === undefined ? true : on(x.Bok_VatFlg),
        // the old journal form's book settings: T.D.S. (Bok_IsTds — Tax Slab, TDS Amount and T.D.S. Details shown),
        // remark required (Bok_RemarkReq), focus after save (Bok_FocusOn), provisional debit note and QD books (not listed)
        // old Bok_CarttonDetail: how the purchase / sale form picks its lines (YarnWise, Carttonwise, ImportTranPurInGenPur …)
        cartoonType: String(x.Bok_CarttonDetail ?? '').trim() || null,
        isTds: on(x.Bok_IsTds), remarkReq: on(x.Bok_RemarkReq), focusOn: String(x.Bok_FocusOn ?? '').trim().toUpperCase() || null,
        provisional: on(x.Bok_IsProvisionalDebitNt), qdBook: on(x.Bok_IsQdBook),
        // the old book settings of type OTHERSETTING that are on (BookSubMst Bok_RptName): InsuranceCalOnUnitBase,
        // TranspoterFillFromPur, PtyGroupLimitChecking, …
        settings: Object.keys(x.otherSettings && typeof x.otherSettings === 'object' ? (x.otherSettings as Record<string, unknown>) : {}).filter((k) => (x.otherSettings as Record<string, unknown>)[k] === true) };
    });
  }

  /** the old software's own pick lists used on the order / bill screens: grades (Grd Rmk, grade-wise rate) and lot numbers */
  async function oldLists(c: number) {
    // the old small masters (Grade, Area, City, State, Country, Unit, Narration, TDS …), kept up in their own master screens
    const mv = (await db.execute<{ id: number; kind: string; code: string | null; name: string; legacy_code: string | null; parent: string | null; extra: Record<string, unknown> | null }>(sql`
      select id, kind, code, trim(name) as name, legacy_code, extra->>'parentId' as parent,
             case when kind in ('TDS', 'TAXSLAB') then extra else null end as extra
      from master_values where company_id = ${c} and is_active and trim(name) <> '' order by trim(name)`)).rows;
    const of = (k: string) => mv.filter((r) => r.kind === k);
    // grade codes stay the old ones (order grade-wise rates point at them); a new grade is G<id>
    const grades = of('GRADE').map((r) => ({ code: r.legacy_code ?? 'G' + r.id, name: r.name }));
    // lc: the old code (DescriptionMst Desc_Code) the old masters keep, e.g. a broker's Brk_City / Brk_Country
    const place = (k: string) => of(k).map((r) => ({ id: Number(r.id), name: r.name, code: r.code, lc: r.legacy_code ?? 'M' + r.id, parentId: r.parent ? Number(r.parent) : null }));
    const places = { areas: place('AREA'), cities: place('CITY'), states: place('STATE'), countries: place('COUNTRY'), itemMainGroups: place('IMAINGRP') };
    const units = of('UNIT').map((r) => r.name);
    // the old Pay. Mode list (DescriptionMst CHEQUEMODE): code + name
    const chequeModes = [['11121', 'CASH'], ['11091', 'CHEQUE'], ['11094', 'IMPS'], ['11092', 'NEFT'], ['11756', 'OFFLINE'], ['11093', 'RTGS'], ['11247', 'TRANSFER']].map(([code, name]) => ({ code, name }));
    const narrations = of('NARRATION').map((r) => r.name);
    // the old Narration Master with its codes (a bank entry's line Remark keeps the code) and Bank Master (party banks)
    const narrationList = of('NARRATION').map((r) => ({ id: Number(r.id), code: r.legacy_code ?? 'N' + r.id, name: r.name }));
    const bankNames = of('BANKNAME').map((r) => ({ id: Number(r.id), code: r.legacy_code ?? String(r.id), name: r.name }));
    // the old sale bill's Other Details: Currency (DescriptionMst CURRENCY, shown by its short code, e.g. INR) and
    // Policy No (DescriptionMst SalPolicy)
    const currencies = of('CURRENCY').map((r) => ({ id: Number(r.id), code: (r.code || r.name).trim(), name: r.name }));
    const salePolicies = of('SALPOLICY').map((r) => ({ id: Number(r.id), code: r.legacy_code ?? String(r.id), name: r.name }));
    // the old Tax Slab Master (TaxMst with its dated rates, TaxSubMst): the journal form's Tax Slab list and, Tax_Type 1,
    // the HSN-wise slabs of its HSN Code
    const taxSlabs = of('TAXSLAB').map((r) => {
      const e = (r.extra ?? {}) as Record<string, unknown>;
      const rates = (Array.isArray(e.rates) ? e.rates : []) as Record<string, unknown>[];
      return { code: String(r.code ?? r.legacy_code ?? r.id), name: r.name, hsnWise: String(e.Tax_Type ?? '0') === '1', desc: String(e.Tax_Desc ?? ''),
        rates: rates.map((x) => ({ date: String(x.date ?? '').slice(0, 10), cgst: Number(x.cgst) || 0, sgst: Number(x.sgst) || 0, igst: Number(x.igst) || 0, cess: Number(x.cess) || 0 })) };
    });
    const tdsSections = of('TDS').map((r) => ({ id: Number(r.id), code: r.code, name: r.name, rate: Number((r.extra ?? {}).Tds_Per ?? 0) || 0, type: String((r.extra ?? {}).Tds_Type ?? '0') }));
    // the old Lot No list: active lots that are not merged (LotMst Lot_IsActive = 1, Lot_FType <> MERGE), as columns + rows
    const lr = (await db.execute<Record<string, unknown>>(sql`
      select id, number, item_id as "itemId", brand_id as "brandId", party_id as "partyId" from lots
      where company_id = ${c} and is_active and upper(coalesce(extra->>'Lot_Ftype', extra->>'Lot_FType', '')) <> 'MERGE' and upper(coalesce(extra->>'Lot_Block', 'NO')) <> 'YES'
        and trim(coalesce(number, '')) <> ''
      order by number`)).rows;
    const cols = ['id', 'number', 'itemId', 'brandId', 'partyId'];
    // item groups whose rates include GST (old ItemGroupMst IG_IsIncludeTax)
    const ig = (await db.execute<{ id: number }>(sql`
      select id from item_groups where company_id = ${c} and coalesce(extra->>'IG_IsIncludeTax', '') in ('1', 'true', 'True')`)).rows.map((r) => Number(r.id));
    // account groups and their parent (old GroupMst Gr_MainGroup): a list "of group 6" is the parties of 6 and of the groups under it
    const accountGroups = (await db.execute<{ id: number; parentId: number | null; name: string }>(sql`
      select id, parent_id as "parentId", name from account_groups where company_id = ${c} order by id`)).rows.map((r) => ({ id: Number(r.id), parentId: r.parentId == null ? null : Number(r.parentId), name: r.name }));
    // the old validation rules that are on, by the form they apply to (old ValidationMst; e.g. rules.SalOrder = [7, 55, 99 …])
    const vr = ((await db.execute<{ r: Record<string, { on?: boolean; forms?: string[] }> | null }>(sql`
      select extra->'validationRules' as r from companies where id = ${c}`)).rows[0]?.r) ?? {};
    const rules: Record<string, number[]> = {};
    for (const [k, v] of Object.entries(vr)) if (v && v.on) for (const f of v.forms ?? []) (rules[f] ??= []).push(Number(k));
    for (const f of Object.keys(rules)) rules[f].sort((a, b) => a - b);
    // the old form settings that are on, by form (old FormSettingMst; e.g. formSettings.SAL = [16, 66 …])
    const fsr = ((await db.execute<{ r: Record<string, { on?: boolean; forms?: string[] }> | null }>(sql`
      select extra->'formSettings' as r from companies where id = ${c}`)).rows[0]?.r) ?? {};
    const formSettings: Record<string, number[]> = {};
    for (const [k, v] of Object.entries(fsr)) if (v && v.on) for (const f of v.forms ?? []) (formSettings[f] ??= []).push(Number(k));
    for (const f of Object.keys(formSettings)) formSettings[f].sort((a, b) => a - b);
    // the value of each form setting that is on (old FrmSetting_Value; e.g. 70: the cash payment limit 10000)
    const formSettingValues: Record<string, string> = {};
    for (const [k, v] of Object.entries(fsr as Record<string, { on?: boolean; value?: unknown }>)) if (v && v.on && v.value != null && String(v.value).trim() !== '') formSettingValues[k] = String(v.value);
    const itemGroups = (await db.execute<{ id: number; name: string }>(sql`select id, name from item_groups where company_id = ${c} order by name`)).rows.map((r) => ({ id: Number(r.id), name: r.name }));
    return { grades, ...places, units, chequeModes, narrations, tdsSections, lots: { cols, rows: lr.map((r) => cols.map((k) => r[k] ?? null)) }, inclTaxGroups: ig, accountGroups, itemGroups, rules, formSettings, formSettingValues, narrationList, bankNames, currencies, salePolicies, taxSlabs };
  }

  /* ---------------------------------------------------------- vouchers */
  // the old FormPermission "Show": a user with rights set sees a register only with Show on its menu (an ADMIN always)
  app.get('/api/vouchers/:slug', read(async (ctx, req) => {
    const def = typeOf(req);
    await assertRight(ctx, formOfDoc(def.type, (q(req) as { subtype?: string }).subtype), 'show');
    return docs.listDocs(ctx, def, q(req) as never);
  }));
  /** a document of this type by its number in the year (old forms: Enter on Bill No opens that bill) */
  app.get('/api/vouchers/:slug/by-number', read(async (ctx, req) => {
    const def = typeOf(req); const no = String(q(req).number ?? '').trim();
    if (!no) throw badRequest('Pass number');
    const r = await ctx.db.execute<{ id: number; number: string }>(sql`
      select id, number from vouchers where company_id = ${ctx.companyId} and fy_id = ${ctx.fyId} and type = ${def.type}
        and upper(number) = upper(${no}) ${Number(q(req).bookId) ? sql`and book_id = ${Number(q(req).bookId)}` : sql``} order by id limit 1`);
    return { doc: r.rows[0] ? { id: Number(r.rows[0].id), number: String(r.rows[0].number) } : null };
  }));
  /** the books a register of this type can show, the most used first: how many entries each has this year (a register
   *  with more than one book shows a book switch, on the most used book at first) */
  app.get('/api/vouchers/:slug/book-usage', read(async (ctx, req) => {
    const def = typeOf(req);
    const r = await ctx.db.execute<{ id: number; name: string; n: string }>(sql`
      with used as (
        select book_id, count(*) as n from vouchers
         where company_id = ${ctx.companyId} and fy_id = ${ctx.fyId} and type = ${def.type} group by book_id)
      select b.id, b.name, coalesce(u.n, 0) as n
        from books b left join used u on u.book_id = b.id
       where b.voucher_type = ${def.type} and b.is_active
         and (b.company_id = ${ctx.companyId} or (b.voucher_type in (${sql.join(SHARED_BOOK_TYPES.map((t) => sql`${t}`), sql`, `)})
              and b.company_id in (select id from companies where id = ${ctx.mcId} or master_company_id = ${ctx.mcId})))
       order by coalesce(u.n, 0) desc, b.name`);
    return r.rows.map((x) => ({ id: Number(x.id), name: x.name, n: Number(x.n) }));
  }));
  /** the party's last rate for an item in this document type up to a date (old order form PartyWiseLastItemRate: a new
   *  line of a sales order starts at the rate of the party's last order of that item) */
  app.get('/api/vouchers/:slug/last-rate', read(async (ctx, req) => {
    const def = typeOf(req); const x = q(req);
    const partyId = Number(x.partyId), itemId = Number(x.itemId);
    if (!partyId || !itemId) throw badRequest('Pass partyId and itemId');
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(x.date ?? '')) ? String(x.date) : null;
    const r = await ctx.db.execute<{ rate: string }>(sql`
      select l.rate from vouchers v join voucher_lines l on l.voucher_id = v.id
       where v.company_id = ${ctx.companyId} and v.type = ${def.type} and v.party_id = ${partyId} and l.item_id = ${itemId}
         and v.status <> 'CANCELLED' ${date ? sql`and v.date <= ${date}` : sql``} ${Number(x.exceptId) ? sql`and v.id <> ${Number(x.exceptId)}` : sql``}
       order by v.date desc, v.id desc, l.id limit 1`);
    return { rate: r.rows[0] ? Number(r.rows[0].rate) : null };
  }));
  app.get('/api/vouchers/:slug/next-number', read((ctx, req) => docs.peekNumber(ctx, typeOf(req).type, Number(q(req).bookId) || null)));
  app.get('/api/print/bank-slip', read((ctx, req) => bankPrints.slipPrint(ctx, q(req).type === 'PAYMENT' ? 'PAYMENT' : q(req).type === 'RECEIPT_RETURN' ? 'RECEIPT_RETURN' : 'RECEIPT', Number(q(req).bankAccountId) || 0, String(q(req).slipNo ?? '').trim())));
  app.get('/api/print/cheques', read((ctx, req) => {
    const d = (x: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(x ?? '')) ? String(x) : new Date().toISOString().slice(0, 10));
    return bankPrints.chequePrint(ctx, Number(q(req).bankAccountId) || 0, d(q(req).from), d(q(req).to));
  }));
  app.get('/api/vouchers/:slug/next-slip', read((ctx, req) => docs.nextSlipNo(ctx, typeOf(req), Number(q(req).bookId) || null, Number(q(req).bankAccountId) || 0)));
  /** open lines of this document type that another document can be made from */
  // old General Purchase Bill (FrmPlyPurchaseBill, Ftype GENPUR): the party's defaults on Enter (its last debit
  // account, the book's last item, the last T.D.S.) and the transpoter's purchase bills not yet charged
  // (book ImportTranPurInGenPur: 'Pending Purchase Bill List For Selected Transpoter')
  app.get('/api/general-purchases/party-defaults', read((ctx, req) => docs.generalPurchaseDefaults(ctx, Number(q(req).partyId) || 0, Number(q(req).bookId) || null, q(req).type === 'sale' ? 'GENERAL_SALE' : 'GENERAL_PURCHASE')));
  app.get('/api/general-purchases/transporter-lines', read((ctx, req) => {
    const to = String(q(req).to ?? '');
    return docs.transporterPurchaseLines(ctx, Number(q(req).partyId) || 0, /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : null, Number(q(req).exceptId) || null);
  }));
  // the purchase return's 'Purchase Bill List' (old FrmItemSelection PURRTN): the party's purchase lines not returned yet
  app.get('/api/purchase-returns/bill-lines', read((ctx, req) => docs.purchaseReturnLines(ctx, Number(q(req).partyId) || 0, Number(q(req).exceptId) || null)));
  app.get('/api/vouchers/:slug/pending-lines', read((ctx, req) => {
    const forType = BY_SLUG[q(req).for ?? '']?.type;
    if (!forType) throw badRequest('Pass ?for=<document slug>');
    return docs.pendingLines(ctx, typeOf(req).type, forType, Number(q(req).partyId) || undefined);
  }));
  app.get('/api/vouchers/:slug/:id', read(async (ctx, req) => {
    const def = typeOf(req);
    const d = await docs.getDoc(ctx, def, idParam(req));
    await assertRight(ctx, formOfDoc(def.type, (d as { subtype?: string | null }).subtype), 'show');
    return d;
  }));
  app.get('/api/vouchers/:slug/:id/print', read((ctx, req) => printData(ctx, typeOf(req), idParam(req))));
  app.get('/api/vouchers/:slug/:id/related', read((ctx, req) => docs.related(ctx, typeOf(req), idParam(req))));
  // Import Excel Data → Purchase Bill Import (old FrmImportExcelData): Get Data marks the bills already in; Save makes the rest
  app.post('/api/import/purchase-bills/check', write((ctx, req) => importBills.checkPurchaseImport(ctx, req.body)));
  app.post('/api/import/purchase-bills', write((ctx, req) => importBills.savePurchaseImport(ctx, req.body), 201));
  app.post('/api/vouchers/:slug', write((ctx, req) => docs.createDoc(ctx, typeOf(req), req.body), 201));
  app.put('/api/vouchers/:slug/:id', write((ctx, req) => docs.updateDoc(ctx, typeOf(req), idParam(req), req.body)));
  app.delete('/api/vouchers/:slug/:id', write((ctx, req) => docs.deleteDoc(ctx, typeOf(req), idParam(req))));
  app.patch('/api/vouchers/:slug/:id/extra', write((ctx, req) => docs.setExtra(ctx, typeOf(req), idParam(req), req.body)));
  app.post('/api/vouchers/:slug/:id/actions/:action', write((ctx, req) => docs.docAction(ctx, typeOf(req), idParam(req), p(req).action, (req.body as { reason?: string } | undefined)?.reason)));
  /** find a document by number (any type) — powers "open record" links */
  app.get('/api/find', read(async (ctx, req) => {
    const number = q(req).number;
    if (!number) throw badRequest('Pass ?number=');
    const rows = await db.select({ id: vouchers.id, type: vouchers.type, number: vouchers.number, date: vouchers.date }).from(vouchers).where(and(eq(vouchers.companyId, ctx.companyId), sql`${vouchers.number} ilike ${number + '%'}`)).limit(20);
    return rows.map((r) => ({ ...r, slug: TYPES[r.type as VoucherType].slug }));
  }));

  /* ---------------------------------------------------------- approvals */
  app.get('/api/approvals', read(async (ctx) => {
    const rows = await db
      .select({ id: vouchers.id, type: vouchers.type, number: vouchers.number, date: vouchers.date, status: vouchers.status, netAmount: vouchers.netAmount, totalQty: vouchers.totalQty, partyId: vouchers.partyId, partyName: accounts.name, partyCity: accounts.city, creditLimit: accounts.creditLimit, createdById: vouchers.createdById, approvalNote: vouchers.approvalNote, updatedAt: vouchers.updatedAt })
      .from(vouchers)
      .leftJoin(accounts, eq(accounts.id, vouchers.partyId))
      .where(and(eq(vouchers.companyId, ctx.companyId), inArray(vouchers.status, ['PENDING_APPROVAL', 'REJECTED'])))
      .orderBy(desc(vouchers.date));
    const ids = rows.map((r) => r.id);
    const logs = ids.length ? await db.select({ voucherId: approvalLogs.voucherId, action: approvalLogs.action, reason: approvalLogs.reason, at: approvalLogs.at, userName: users.name }).from(approvalLogs).leftJoin(users, eq(users.id, approvalLogs.userId)).where(inArray(approvalLogs.voucherId, ids)).orderBy(asc(approvalLogs.at)) : [];
    const creators = await db.select({ id: users.id, name: users.name }).from(users);
    // every party's balance in one query (was one pair of queries per party)
    const balances = new Map<number, number>();
    const pids = [...new Set(rows.map((r) => r.partyId).filter((x): x is number => !!x))];
    if (pids.length) {
      const b = await db.execute<{ id: number; bal: string }>(sql`
        select a.id, (case when a.opening_type = 'DR' then a.opening_balance else -a.opening_balance end)
          + coalesce((select sum(e.debit - e.credit) from ledger_entries e where e.account_id = a.id and e.company_id = ${ctx.companyId} and e.ledger_period = ${ctx.period}), 0) as bal
        from accounts a where a.company_id = ${ctx.mcId} and a.id in ${sql.raw('(' + pids.map(Number).join(',') + ')')}`);
      for (const r of b.rows) balances.set(Number(r.id), Math.round(Number(r.bal) * 100) / 100);
    }
    return rows.map((r) => ({
      ...r,
      slug: TYPES[r.type as VoucherType].slug,
      typeLabel: TYPES[r.type as VoucherType].label,
      partyBalance: r.partyId ? balances.get(r.partyId) : null,
      createdBy: creators.find((u) => u.id === r.createdById)?.name ?? null,
      reasons: logs.filter((l) => l.voucherId === r.id && l.action === 'SUBMITTED').map((l) => l.reason).filter(Boolean).pop() ?? null,
      history: logs.filter((l) => l.voucherId === r.id)
    }));
  }));

  /* ------------------------------------------------------- e-way bills */
  // the e-way bill screen (old FrmMultipleEwayBill 'Multiple Eway Bill Upload')
  // Final Report — Trail Balance, Profit & Loss, Balance Sheet (old Account Reports › Final Report)
  app.get('/api/final-report/defaults', read((ctx) => finalRep.defaults(ctx)));
  app.get('/api/final-report/closing', read((ctx, req) => finalRep.closingBalance(ctx, q(req))));
  app.get('/api/final-report/trail-balance', read((ctx, req) => finalRep.trailBalance(ctx, q(req))));
  app.get('/api/final-report/monthly', read((ctx, req) => finalRep.monthly(ctx, q(req))));
  app.post('/api/final-report/profit-loss', write((ctx, req) => finalRep.profitLoss(ctx, req.body)));
  app.post('/api/final-report/balance-sheet', write((ctx, req) => finalRep.balanceSheet(ctx, req.body)));
  // Auto DebitNote (Interest) — the old frmAutoDebitNote
  app.get('/api/auto-debit-notes/data', read((ctx, req) => autoDn.getData(ctx, q(req))));
  app.get('/api/auto-debit-notes/defaults', read((ctx, req) => autoDn.defaults(ctx, q(req))));
  app.get('/api/auto-debit-notes/nav', read((ctx, req) => autoDn.nav(ctx, q(req))));
  app.get('/api/auto-debit-notes', read((ctx, req) => autoDn.list(ctx, q(req))));
  app.get('/api/auto-debit-notes/:id', read((ctx, req) => autoDn.open(ctx, idParam(req))));
  app.post('/api/auto-debit-notes', write((ctx, req) => autoDn.save(ctx, req.body), 201));
  app.delete('/api/auto-debit-notes/:id', write((ctx, req) => autoDn.remove(ctx, idParam(req))));
  app.put('/api/auto-debit-notes/:id/tds', write((ctx, req) => autoDn.saveTds(ctx, idParam(req), req.body)));
  app.delete('/api/auto-debit-notes/:id/tds', write((ctx, req) => autoDn.deleteTds(ctx, idParam(req))));
  // Pending Bill Adjustment — the old FrmPendingAdjustment (OTHERBILL)
  app.get('/api/pending-bill-adjustments/meta', read((ctx) => pendAdj.meta(ctx)));
  app.get('/api/pending-bill-adjustments/bills', read((ctx, req) => pendAdj.bills(ctx, q(req))));
  app.get('/api/pending-bill-adjustments/nav', read((ctx, req) => pendAdj.nav(ctx, q(req))));
  app.get('/api/pending-bill-adjustments', read((ctx, req) => pendAdj.list(ctx, q(req))));
  app.get('/api/pending-bill-adjustments/:id', read((ctx, req) => pendAdj.open(ctx, idParam(req))));
  app.post('/api/pending-bill-adjustments', write((ctx, req) => pendAdj.save(ctx, req.body), 201));
  app.put('/api/pending-bill-adjustments/:id', write((ctx, req) => pendAdj.update(ctx, idParam(req), req.body)));
  app.delete('/api/pending-bill-adjustments/:id', write((ctx, req) => pendAdj.remove(ctx, idParam(req))));
  // Payment Followup List / Entry — the old FrmPaymentFollowupList / FrmPaymentFollowupEntry
  app.get('/api/payment-followups/list', read((ctx, req) => payFl.list(ctx, q(req))));
  app.get('/api/payment-followups/meta', read((ctx, req) => payFl.meta(ctx, q(req))));
  app.get('/api/payment-followups/:id', read((ctx, req) => payFl.open(ctx, idParam(req))));
  app.post('/api/payment-followups', write((ctx, req) => payFl.save(ctx, req.body), 201));
  app.put('/api/payment-followups/:id', write((ctx, req) => payFl.update(ctx, idParam(req), req.body)));
  app.post('/api/payment-followups/:id/open', write((ctx, req) => payFl.reopen(ctx, idParam(req))));
  app.delete('/api/payment-followups/:id', write((ctx, req) => payFl.remove(ctx, idParam(req))));
  // Account ledger reports — Multiple / Group wise / Account confirmation ledger (old Report Selection)
  app.get('/api/ledger-reports/meta', read((ctx) => ledRep.meta(ctx)));
  app.get('/api/ledger-reports/data', read((ctx, req) => ledRep.data(ctx, q(req))));
  app.get('/api/ledger-reports/tds194q', read((ctx, req) => ledRep.tds194q(ctx, q(req))));
  // Registers / Outstanding / Stock / Order & dispatch reports of the old Report Selection
  app.get('/api/registers/meta', read((ctx) => regs.meta(ctx)));
  app.get('/api/registers/run', read((ctx, req) => regs.run(ctx, q(req))));
  app.get('/api/eway-screen/list', read((ctx, req) => ewaymulti.list(ctx, q(req))));
  app.post('/api/eway-screen/update-master', write((ctx, req) => ewaymulti.updateMaster(ctx, req.body)));
  app.post('/api/eway-screen/export-json', read((ctx, req) => ewaymulti.exportJson(ctx, req.body)));
  app.post('/api/eway-screen/import-numbers', write((ctx, req) => ewaymulti.importNumbers(ctx, req.body)));
  app.post('/api/eway-screen/close', write((ctx, req) => ewaymulti.closeEwb(ctx, req.body)));
  app.post('/api/eway-screen/file', write((ctx, req) => ewaymulti.file(ctx, req.body)));
  app.get('/api/eway-screen/settings', read((ctx) => ewaymulti.settings(ctx)));
  app.put('/api/eway-screen/settings', write((ctx, req) => ewaymulti.saveSettings(ctx, req.body)));
  app.get('/api/eway-bills', read(async (ctx, req) => {
    const res = await docs.listDocs(ctx, TYPES.SALE_BILL, { ...q(req), pageSize: Number(q(req).pageSize) || 500 } as never);
    const data = (res.data as Record<string, unknown>[]).filter((r) => r.ewbStatus !== 'NOT_REQUIRED');
    return { ...res, data, total: data.length };
  }));
  app.post('/api/eway-bills/bulk-generate', write((ctx, req) => eway.generateEwbBulk(ctx, z.object({ ids: z.array(z.coerce.number().int()) }).parse(req.body).ids)));
  app.post('/api/eway-bills/:id/generate', write((ctx, req) => eway.generateEwb(ctx, idParam(req), req.body)));
  app.post('/api/eway-bills/:id/part-b', write((ctx, req) => eway.updatePartB(ctx, idParam(req), req.body)));
  app.post('/api/eway-bills/:id/cancel', write((ctx, req) => eway.cancelEwb(ctx, idParam(req), (req.body as { reason?: string } | undefined)?.reason)));
  app.post('/api/eway-bills/:id/extend', write((ctx, req) => eway.extendEwb(ctx, idParam(req), req.body)));
  app.post('/api/eway-bills/:id/deliver', write((ctx, req) => eway.markDelivered(ctx, idParam(req))));
  app.post('/api/eway-bills/:id/einvoice', write((ctx, req) => eway.generateEinvoice(ctx, idParam(req))));

  /* ------------------------------------------------------------ accounts */
  app.get('/api/vouchers/:slug/:id/delivery-details', read((ctx, req) => orderDelivery.deliveryDetails(ctx, idParam(req))));
  app.get('/api/vouchers/:slug/:id/party-info', read((ctx, req) => orderDelivery.orderPartyInfo(ctx, idParam(req), Number(q(req).partyId) || undefined)));
  app.post('/api/vouchers/sales-orders/:id/update-all', write((ctx, req) => orderUpdate.updateAll(ctx, idParam(req), req.body)));
  app.get('/api/adjustment-module', read((ctx, req) => adjustModule.data(ctx, q(req))));
  app.post('/api/adjustment-module', write((ctx, req) => adjustModule.save(ctx, req.body)));
  app.get('/api/year-end', read((ctx, req) => yearEnd.meta(ctx, q(req) as never)));
  app.post('/api/year-end/run', write((ctx, req) => yearEnd.run(ctx, req.body)));
  app.post('/api/year-end/revert', write((ctx, req) => yearEnd.revert(ctx, req.body)));
  app.post('/api/year-end/stock-jv', write((ctx, req) => yearEnd.stockJv(ctx, req.body)));
  app.get('/api/transaction-locks', read((ctx) => tranLock.list(ctx)));
  app.get('/api/transaction-locks/detail', read((ctx, req) => tranLock.detail(ctx, q(req) as never)));
  app.put('/api/transaction-locks', write((ctx, req) => tranLock.save(ctx, req.body)));
  app.delete('/api/transaction-locks', write((ctx, req) => tranLock.remove(ctx, q(req) as never)));
  app.get('/api/bank-reco', read((ctx, req) => bankreco.bankEntries(ctx, q(req) as never)));
  app.put('/api/bank-reco', write((ctx, req) => bankreco.setCleared(ctx, req.body)));
  app.post('/api/bank-reco/auto-match', read((ctx, req) => bankreco.autoMatch(ctx, req.body)));
  // old GetSelectedPartyBank: the party's bank on its latest receipt in this company (Top 1 RecS_PbnkAc Order By Rec_VchDt Desc)
  // old GetSelectedPartyBank: Select Top 1 RecS_PbnkAc From RecMst/RecSubMst Where RecS_Pcode = party And ComCode = company
  // Order By Rec_VchDt Desc — the party's latest bank / cash entry of any kind (receipt, payment, returns, contra), so a
  // party whose latest entry is a payment gets no bank, as in the old software.
  app.get('/api/accounts/:id/last-party-bank', read(async (ctx, req) => {
    const r = (await ctx.db.execute<{ b: string | null }>(sql`select extra->>'partyBank' as b from vouchers
      where company_id = ${ctx.companyId} and party_id = ${idParam(req)}
        and type in ('RECEIPT', 'RECEIPT_RETURN', 'PAYMENT', 'PAYMENT_RETURN', 'CONTRA') order by date desc, id desc limit 1`)).rows[0];
    return { bankName: r?.b ?? '' };
  }));
  // old OnPartySelection (bank account chosen): its balance as on today (PartyDetailPro) and its C.C. limit (P_CrLimit)
  app.get('/api/accounts/:id/balance', read(async (ctx, req) => {
    const asOn = /^\d{4}-\d{2}-\d{2}$/.test(String(q(req).asOn ?? '')) ? String(q(req).asOn) : undefined;
    const [a] = await ctx.db.select({ creditLimit: accounts.creditLimit }).from(accounts).where(and(eq(accounts.id, idParam(req)), eq(accounts.companyId, ctx.mcId)));
    if (!a) throw notFound('Account');
    return { balance: await docs.accountBalance(ctx, idParam(req), asOn), creditLimit: Number(a.creditLimit) || 0 };
  }));
  app.get('/api/accounts/:id/open-bills', read((ctx, req) => {
    const side = q(req).side === 'payable' ? 'payable' : 'receivable';
    const asOn = /^\d{4}-\d{2}-\d{2}$/.test(String(q(req).asOn ?? '')) ? String(q(req).asOn) : undefined;
    return docs.openBills(ctx, idParam(req), side, Number(q(req).exclude) || undefined, { settled: q(req).settled === '1', asOn });
  }));
  // old Search Bill No: the party of an open bill (receipt: sale bills · payment: purchase bills)
  app.get('/api/bills/find', read(async (ctx, req) => {
    const out = await docs.findBillParty(ctx, String(q(req).number ?? ''), q(req).side === 'payable' ? 'payable' : 'receivable');
    if (!out) throw notFound('Bill No');
    return out;
  }));
  // old UpdateCheueNo: the next cheque no of a bank account (bank payment, mode CHEQUE)
  app.get('/api/vouchers/payments/next-cheque', read((ctx, req) => docs.nextChequeNo(ctx, Number(q(req).bankAccountId) || 0)));
  app.get('/api/accounts/:id/summary', read(async (ctx, req) => {
    const id = idParam(req);
    const [a] = await db.select().from(accounts).where(and(eq(accounts.id, id), eq(accounts.companyId, ctx.mcId)));
    if (!a) throw notFound('Account');
    const balance = await docs.accountBalance(ctx, id);
    const side = a.kind === 'SUPPLIER' ? 'payable' : 'receivable';
    const out = await rep.outstanding(ctx, side, { partyId: id });
    const recent = await db.select({ id: vouchers.id, type: vouchers.type, number: vouchers.number, date: vouchers.date, amount: vouchers.amount, mode: vouchers.mode, netAmount: vouchers.netAmount }).from(vouchers).where(and(eq(vouchers.companyId, ctx.companyId), eq(vouchers.partyId, id))).orderBy(desc(vouchers.date), desc(vouchers.id)).limit(10);
    const fyTotals = await db.execute(sql`select type, count(*) as n, coalesce(sum(net_amount),0) as amt from vouchers where company_id = ${ctx.companyId} and fy_id = ${ctx.fyId} and party_id = ${id} group by type`);
    return {
      account: a,
      balance: Math.abs(balance),
      balanceType: balance >= 0 ? 'DR' : 'CR',
      outstanding: out.totals.total,
      overdue: out.totals.overdue,
      maxOverdueDays: Math.max(0, ...out.bills.map((b) => b.overdueDays)),
      creditUsedPct: a.creditLimit > 0 ? Math.round((Math.max(0, balance) / a.creditLimit) * 100) : null,
      bills: out.bills,
      recent,
      fyTotals: fyTotals.rows.map((r: Record<string, unknown>) => ({ type: r.type, count: Number(r.n), amount: Number(r.amt) }))
    };
  }));

  /** credit position of a whole party group (old Mistry): what all its parties owe, the group's credit limit
   *  (group master Brk_CrLimit; else the parties' own limits added up) and what is overdue across them */
  app.get('/api/party-groups/:id/summary', read(async (ctx, req) => {
    const id = idParam(req);
    const [g] = await db.select().from(persons).where(and(eq(persons.id, id), eq(persons.companyId, ctx.mcId), eq(persons.role, 'PARTY_GROUP')));
    if (!g) throw notFound('Party group');
    const side = q(req).side === 'payable' ? 'payable' : 'receivable';
    const members = await db.select({ id: accounts.id, creditLimit: accounts.creditLimit }).from(accounts).where(and(eq(accounts.companyId, ctx.mcId), eq(accounts.partyGroupId, id)));
    const out = await rep.outstanding(ctx, side, { partyGroupId: id });
    const gx = (g.extra ?? {}) as Record<string, unknown>;
    const own = Number(gx.Brk_CrLimit) || 0;
    const creditLimit = own > 0 ? own : members.reduce((a, m) => a + (Number(m.creditLimit) || 0), 0);
    const outstanding = out.totals.net;
    return {
      group: { id: g.id, name: g.name },
      parties: members.length,
      outstanding,
      overdue: out.totals.overdue,
      maxOverdueDays: Math.max(0, ...out.bills.map((b) => b.overdueDays)),
      creditLimit,
      creditUsedPct: creditLimit > 0 ? Math.round((Math.max(0, outstanding) / creditLimit) * 100) : null
    };
  }));

  /* ---------------------------------------------- purchase bill: the bill of a supplier invoice number (old CheckPtyInvNo) */
  app.get('/api/purchase-bills/by-invoice', read(async (ctx, req) => {
    const p = q(req);
    if (!Number(p.partyId) || !String(p.invNo ?? '').trim()) throw badRequest('Pass partyId and invNo');
    return { bill: await docs.purchaseByInvoice(ctx, Number(p.partyId), String(p.invNo), Number(p.exceptId) || undefined) };
  }));

  /* ---------------------------------------------- dispatch schedule pick lists (old FrmDispatchSchedule) */
  app.get('/api/dispatch-schedule/orders', read((ctx, req) => schedule.scheduleOrders(ctx, q(req) as never)));
  app.get('/api/dispatch-schedule/stock', read((ctx, req) => schedule.scheduleStock(ctx, q(req) as never)));

  /* ------------------------------------------------------------- reports */
  app.get('/api/reports/ledger/:id', read((ctx, req) => rep.ledger(ctx, idParam(req), q(req).from, q(req).to)));
  app.get('/api/reports/trial-balance', read((ctx, req) => rep.trialBalance(ctx, q(req).asOn)));
  app.get('/api/reports/profit-loss', read((ctx, req) => rep.profitLoss(ctx, q(req).from, q(req).to)));
  app.get('/api/reports/balance-sheet', read((ctx, req) => rep.balanceSheet(ctx, q(req).asOn)));
  /** ?side=receivable|payable&groupBy=party|group|partyGroup|salesPerson|collectionPerson|broker|city|area|state
   *  &basis=bill|due&buckets=30,60,90,180&overdueOnly=1&minDays=&partyId=&groupId=&brokerId=&salesPersonId=&collectionPersonId=&asOn= */
  app.get('/api/reports/outstanding', read((ctx, req) => {
    const x = q(req);
    const n = (k: string) => Number(x[k]) || undefined;
    // the same report asked again (switching tabs, coming back) is not worked out again until something is saved
    return memo('osr|' + [ctx.companyId, ctx.mcId, ctx.period].join('|') + '|' + JSON.stringify(x), 300_000, () => rep.outstanding(ctx, x.side === 'payable' ? 'payable' : 'receivable', {
      asOn: x.asOn, partyId: n('partyId'), groupId: n('groupId'), brokerId: n('brokerId'), salesPersonId: n('salesPersonId'), collectionPersonId: n('collectionPersonId'),
      groupBy: (x.groupBy as never) || 'party', basis: x.basis === 'due' ? 'due' : 'bill', overdueOnly: x.overdueOnly === '1' || x.overdueOnly === 'true', minDays: n('minDays'),
      buckets: x.buckets ? x.buckets.split(',').map(Number).filter((v) => v > 0) : undefined
    }));
  }));
  app.get('/api/reports/sales-analysis', read((ctx, req) => an.salesAnalysis(ctx, q(req))));
  app.get('/api/reports/pending-orders', read((ctx, req) => an.pendingOrders(ctx, q(req))));
  app.get('/api/reports/brokerage', read((ctx, req) => an.brokerage(ctx, q(req))));
  app.get('/api/reports/collections', read((ctx, req) => an.collections(ctx, q(req))));
  app.get('/api/reports/day-book', read((ctx, req) => an.dayBook(ctx, q(req))));
  app.get('/api/reports/interest', read((ctx, req) => an.interest(ctx, q(req))));
  app.post('/api/reports/interest/debit-notes', write((ctx, req) => an.createInterestNotes(ctx, req.body), 201));
  app.get('/api/reports/group-summary', read((ctx, req) => an.groupSummary(ctx, q(req))));
  app.get('/api/reports/tds-tcs', read((ctx, req) => an.tdsTcs(ctx, q(req))));
  app.get('/api/reports/stock', read((ctx, req) => rep.stockSummary(ctx, { itemId: Number(q(req).itemId) || undefined, godownId: Number(q(req).godownId) || undefined, asOn: q(req).asOn, q: q(req).q })));
  app.get('/api/reports/stock-ledger/:id', read((ctx, req) => rep.stockLedger(ctx, idParam(req), q(req).from, q(req).to)));
  app.get('/api/reports/gstr1', read(async (ctx, req) => {
    const fy = await docs.loadFy(ctx);
    return rep.gstr1(ctx, q(req).from ?? fy.startDate, q(req).to ?? fy.endDate);
  }));
  app.get('/api/reports/gstr3b', read(async (ctx, req) => {
    const fy = await docs.loadFy(ctx);
    return rep.gstr3b(ctx, q(req).from ?? fy.startDate, q(req).to ?? fy.endDate);
  }));
  app.post('/api/assistant/ask', read((ctx, req) => assistant.ask(ctx, String((req.body as { q?: string } | undefined)?.q ?? ''))));
  app.get('/api/assistant/insights', read((ctx) => assistant.insights(ctx)));
  app.get('/api/outstanding-print', read((ctx, req) => outstandingPrint(ctx, q(req))));
  app.get('/api/reports/sold-unsold', read((ctx, req) => trading.soldUnsold(ctx, q(req))));
  app.get('/api/reports/purchase-stock', read((ctx, req) => trading.purchaseStock(ctx, q(req))));
  app.get('/api/whatsapp/messages', read((ctx, req) => wa.listMessages(ctx, q(req))));
  app.post('/api/whatsapp/messages/:id/sent', write((ctx, req) => wa.markSent(ctx, idParam(req), String((req.body as { status?: string })?.status ?? 'SENT'))));
  // share buttons on documents and the outstanding report
  app.post('/api/share/whatsapp/:id', write((ctx, req) => share.whatsappDoc(ctx, idParam(req))));
  app.post('/api/share/email/:id', write((ctx, req) => share.emailDoc(ctx, idParam(req), (req.body as { to?: string })?.to)));
  app.post('/api/share/manual', write((ctx, req) => share.shareManual(ctx, (req.body ?? {}) as never)));
  app.post('/api/share/report', write((ctx, req) => share.shareReport(ctx, (req.body ?? {}) as never)));
  app.post('/api/share/outstanding', write((ctx, req) => share.shareOutstanding(ctx, (req.body ?? {}) as never)));
  app.get('/api/email/messages', read((ctx, req) => mail.listEmails(ctx, q(req))));
  app.post('/api/email/messages/:id/retry', write((ctx, req) => mail.setStatus(ctx, idParam(req), 'PENDING')));
  app.post('/api/email/messages/:id/skip', write((ctx, req) => mail.setStatus(ctx, idParam(req), 'SKIPPED')));
  app.post('/api/email/document/:id', write((ctx, req) => mail.queueDocumentEmail(ctx, idParam(req), (req.body ?? {}) as never)));
  app.post('/api/email/queue/:id', write((ctx, req) => mail.enqueueEmailFor(ctx, idParam(req)).then(() => ({ ok: true }))));
  app.get('/api/email/settings', read((ctx) => mail.getSettings(ctx)));
  app.put('/api/email/settings', write((ctx, req) => mail.saveSettings(ctx, (req.body ?? {}) as never)));
  app.post('/api/email/test', write((ctx, req) => mail.testEmail(ctx, String((req.body as { to?: string })?.to ?? ''))));
  app.get('/api/whatsapp/settings', read((ctx) => wac.getSettings(ctx)));
  app.put('/api/whatsapp/settings', write((ctx, req) => wac.saveSettings(ctx, (req.body ?? {}) as never)));
  app.get('/api/whatsapp/cloud/templates', read(async (ctx) => {
    const texts = wac.templateTexts();
    try { return { texts, status: await wac.templateStatus(ctx) }; } catch (e) { return { texts, status: [], error: (e as Error).message }; }
  }));
  app.post('/api/whatsapp/cloud/templates/submit', write((ctx) => wac.submitTemplates(ctx)));
  app.post('/api/whatsapp/cloud/test', write((ctx, req) => wac.testSend(ctx, String((req.body as { to?: string })?.to ?? ''))));
  // Meta webhook: no login (Meta calls it); checked by the verify token / app secret signature
  await app.register(async (r) => {
    r.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));
    r.get('/api/whatsapp/webhook', async (req, reply) => {
      const ch = await wac.verifyWebhook(db, req.query as Record<string, unknown>);
      return ch === null ? reply.status(403).send('forbidden') : reply.type('text/plain').send(ch);
    });
    r.post('/api/whatsapp/webhook', async (req, reply) => {
      const res = await wac.receiveWebhook(db, req.body as Buffer, req.headers['x-hub-signature-256'] as string | undefined);
      return res.ok ? { ok: true } : reply.status(401).send({ ok: false });
    });
  });
  app.post('/api/whatsapp/claim', write((ctx, req) => { wa.beat(String((req.body as { info?: string })?.info ?? '')); return wa.claim(ctx, Number((req.body as { limit?: number })?.limit) || 10); }));
  app.post('/api/whatsapp/messages/:id/result', write((ctx, req) => wa.report(ctx, idParam(req), (req.body ?? {}) as never)));
  app.post('/api/whatsapp/messages/:id/retry', write((ctx, req) => wa.retry(ctx, idParam(req))));
  app.post('/api/whatsapp/queue/:id', write((ctx, req) => wa.enqueueFor(ctx, idParam(req)).then(() => ({ ok: true }))));
  app.get('/api/whatsapp/templates', read((ctx) => wa.templates(ctx)));
  app.put('/api/whatsapp/templates', write((ctx, req) => wa.saveTemplate(ctx, req.body as never)));
  app.get('/api/saved-queries', read(async (_ctx, req) => { const x = q(req); return savedq.listSaved(x.type || undefined, x.bookLists ? x.bookLists.split(',').map(Number) : undefined); }));
  app.get('/api/manage-desk/stock', read((ctx, req) => { const x = q(req); return savedq.deskStock(ctx, { from: x.from || '2000-04-01', to: x.to || new Date().toISOString().slice(0, 10), companies: x.companies, costCenters: x.costCenters, days: x.days }); }));
  app.get('/api/manage-desk/monthly', read((ctx, req) => { const x = q(req); const to = x.to || new Date().toISOString().slice(0, 10); return savedq.deskMonthly(ctx, { from: x.from || to.slice(0, 8) + '01', to, companies: x.companies, costCenters: x.costCenters }); }));
  app.get('/api/manage-desk/order-status', read((ctx, req) => { const x = q(req); const to = x.to || new Date().toISOString().slice(0, 10); return savedq.deskOrderStatus(ctx, { from: x.from || to.slice(0, 8) + '01', to, companies: x.companies, costCenters: x.costCenters }); }));
  app.get('/api/manage-desk/outstanding', read((ctx, req) => { const x = q(req); return savedq.deskOutstanding(ctx, { from: x.from || '2000-04-01', to: x.to || new Date().toISOString().slice(0, 10), companies: x.companies, costCenters: x.costCenters, type: x.type, layout: x.layout }); }));
  app.get('/api/saved-queries/:id/data', read((ctx, req) => { const x = q(req); return savedq.runSaved(ctx, Number((req.params as { id: string }).id), { from: x.from || '2000-04-01', to: x.to || new Date().toISOString().slice(0, 10), companies: x.companies, costCenters: x.costCenters, type: x.type, status: x.status }); }));
  app.get('/api/reports/purchase-stock-summary', read((ctx, req) => trading.purchaseStockSummary(ctx, q(req))));
  app.get('/api/reports/sold-unsold-brand', read((ctx, req) => trading.soldUnsoldByBrand(ctx, q(req))));
  app.put('/api/reports/purchase-stock/lock', write((ctx, req) => trading.setStockLock(ctx, req.body as { lineIds?: number[]; lock?: boolean })));
  app.get('/api/reports/purchase-stock/:id/deliveries', read((ctx, req) => orderDelivery.purchaseLineDeliveries(ctx, idParam(req))));
  app.put('/api/reports/purchase-stock/clear', write((ctx, req) => trading.setStockClear(ctx, req.body as { lineIds?: number[]; clear?: boolean })));
  app.get('/api/outstanding-print/filters', read((ctx) => outstandingFilters(ctx)));
  app.get('/api/report-designs', read(async () => oldrep.listDesigns()));
  app.get('/api/report-designs/:id', read(async (ctx, req) => ({ xml: oldrep.designXml(idParam(req)) })));
  app.get('/api/report-designs/:id/data', read((ctx, req) => oldrep.reportData(ctx, idParam(req), q(req))));
  app.get('/api/reports/list', read(async () => Object.entries(tables.REPORTS).map(([key, title]) => ({ key, title }))));
  app.get('/api/reports/table/:key', read((ctx, req) => tables.reportTable(ctx, p(req).key, q(req))));
  app.get('/api/reports/dashboard', read((ctx, req) => rep.dashboard(ctx, q(req).from, q(req).to)));
  app.get('/api/reports/register/:slug', read((ctx, req) => docs.listDocs(ctx, typeOf(req), { ...q(req), pageSize: Number(q(req).pageSize) || 1000 } as never)));

  /* --------------------------------------------------------------- audit */
  app.get('/api/audit', read(async (ctx, req) => {
    requireRole(ctx, ['ADMIN', 'ACCOUNTANT'], 'view the audit log');
    const { entity, entityId, limit } = q(req);
    return db
      .select({ id: auditLogs.id, entity: auditLogs.entity, entityId: auditLogs.entityId, action: auditLogs.action, summary: auditLogs.summary, at: auditLogs.at, userName: users.name })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.userId))
      .where(and(eq(auditLogs.companyId, ctx.companyId), entity ? eq(auditLogs.entity, entity) : undefined, entityId ? eq(auditLogs.entityId, Number(entityId)) : undefined))
      .orderBy(desc(auditLogs.at))
      .limit(Math.min(Number(limit) || 100, 1000));
  }));
}
