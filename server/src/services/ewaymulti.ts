/**
 * The e-way bill screen as the old FrmMultipleEwayBill ('Multiple Eway Bill Upload'), Type SAL.
 *
 * Show Data lists the sale bills of the dates (Status Pending / Clear / All on the IRN in EINVOICE, on the e-way bill
 * no in EWAYBILL) with the party, ship-to and transpoter details the portal needs; Update Master Info writes the edited
 * details back to the masters and the bill; the Export Json menu writes the NIC JSON (e-way bill bulk, e-invoice,
 * e-way bill by IRN); Auto Update From Excel reads the numbers back from the portal's Excel; Close Eway Bill keeps the
 * closing date and remark. Live filing goes through the TaxPro GSP (decrypted API) with the company's e-invoice /
 * e-way bill API user, once the TaxPro ASP keys are set on the server — nothing is filed or made up without them.
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { accounts, companies, transporters, vouchers } from '../db/schema.js';
import { notFound, unprocessable } from '../lib/errors.js';
import { requireRole, type Ctx } from './context.js';
import { TYPES } from './types.js';

const def = TYPES.SALE_BILL;
const s = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
const n = (v: unknown) => Number(v) || 0;
const r2 = (x: number) => Math.round(x * 100) / 100;
const dmy = (d: unknown) => { const t = s(d).slice(0, 10); const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };

// ---------------------------------------------------------------- the list (Show Data)

export const listQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['Pending', 'Clear', 'All']).default('All'),
  mode: z.enum(['EINVOICE', 'EWAYBILL']).default('EINVOICE'),
  subType: z.string().max(40).optional().default(''),
  viaTransporter: z.coerce.boolean().optional().default(false)
});

/** old SimpleButton1_Click, Type SAL: SalesMst of the dates with the party (Pty), the ship-to (DelyPty = Sal_DeleVedBy),
 *  the transpoter (TranPty), the first line's item - grade - brand, the godown, and the KM from the pincode table */
export async function list(ctx: Ctx, raw: unknown) {
  const q = listQuery.parse(raw);
  const key = q.mode === 'EINVOICE' ? sql`v.irn` : sql`v.ewb_no`;
  const st = q.status === 'Pending' ? sql`and coalesce(${key}, '') = ''` : q.status === 'Clear' ? sql`and coalesce(${key}, '') <> ''` : sql``;
  // EINVOICE Sub Type (old: B2B — not SEZ, a GST state; SEZ / export with or without tax)
  const tax = sql`(coalesce(v.cgst_amount, 0) + coalesce(v.sgst_amount, 0) + coalesce(v.igst_amount, 0))`;
  const sez = sql`coalesce(p.extra->>'P_IsSez', '0') in ('1', 'True', 'true')`;
  const stc = sql`coalesce(nullif(p.state_code, ''), '0')::int`;
  const sub = q.mode !== 'EINVOICE' ? sql`` : q.subType === 'B2B' ? sql`and not ${sez} and ${stc} > 0`
    : q.subType === 'SEZWP' ? sql`and ${sez} and ${tax} > 0` : q.subType === 'SEZWOP' ? sql`and ${sez} and ${tax} = 0`
    : q.subType === 'EXPWP' ? sql`and not ${sez} and ${stc} = 0 and ${tax} > 0` : q.subType === 'EXPWOP' ? sql`and not ${sez} and ${stc} = 0 and ${tax} = 0` : sql``;
  const [co] = await ctx.db.select().from(companies).where(eq(companies.id, ctx.companyId));
  const coPin = s(co?.pincode);
  const r = await ctx.db.execute<Record<string, unknown>>(sql`
    select v.id, v.number, v.date, b.name as "bookName", v.status, v.party_id as "partyId", p.name as "partyName", p.mobile as "partyMobile",
           p.gstin as "partyGstin", p.city as "partyCity", p.state_code as "partyState", p.email as "partyEmail", p.address1 as "partyAddress",
           p.pincode as "partyPin", p.extra->>'P_GSTKM' as "partyKm",
           v.delivery_party_id as "shipId", d.name as "shipName", d.address1 as "shipAddress", d.city as "shipCity", d.state_code as "shipState",
           d.email as "shipEmail", d.gstin as "shipGstin", d.pincode as "shipPin", d.extra->>'P_GSTKM' as "shipGstKm", v.delivery_address as "delAddress",
           v.transporter_id as "transporterId", t.name as "transporterName", t.gstin as "transporterGstin", t.address as "transporterAddress",
           t.extra->>'pincode' as "transporterPin", v.vehicle_no as "vehicleNo", v.net_amount as "netAmount", v.total_weight as "weight", v.total_pcs as pcs,
           v.extra->>'godownCompanyId' as "godownId", g.name as "godownName", g.extra->>'Brk_Pincode' as "godownPin",
           v.ewb_no as "ewbNo", v.irn, v.ack_no as "ackNo", v.ack_date as "ackDate", v.extra->>'ewbCloserDt' as "closerDt", v.extra->>'ewbCloserRmk' as "closerRmk",
           (select concat_ws(' - ', i.name, coalesce(l.grade, ''), coalesce(l.brand, '')) from voucher_lines l left join items i on i.id = l.item_id
             where l.voucher_id = v.id order by l.line_no limit 1) as "itemDetail"
      from vouchers v
      left join books b on b.id = v.book_id
      left join accounts p on p.id = v.party_id
      left join accounts d on d.id = coalesce(v.delivery_party_id, v.party_id)
      left join transporters t on t.id = v.transporter_id
      left join persons g on g.id::text = v.extra->>'godownCompanyId'
     where v.company_id = ${ctx.companyId} and v.type = 'SALE_BILL' and v.date >= ${q.from} and v.date <= ${q.to} ${st} ${sub}
     order by v.date, v.id`);
  const pins = new Set<string>();
  const fromOf = (x: Record<string, unknown>) => (q.viaTransporter ? s(x.transporterPin) : s(x.godownPin) || coPin);
  r.rows.forEach((x) => { const f = fromOf(x), t = s(x.shipPin); if (f && t) pins.add(f + '|' + t); });
  const km = new Map<string, number>();
  if (pins.size) {
    const kr = await ctx.db.execute<{ f: string; t: string; km: number }>(sql`select from_pin as f, to_pin as t, km from pincode_km
      where (from_pin, to_pin) in (${sql.join([...pins].map((k) => { const [a, b] = k.split('|'); return sql`(${a}, ${b})`; }), sql`, `)})`);
    kr.rows.forEach((x) => km.set(x.f + '|' + x.t, n(x.km)));
  }
  return {
    fromPin: coPin,
    rows: r.rows.map((x) => {
      const f = fromOf(x), t = s(x.shipPin);
      return { ...x, cancelled: x.status === 'CANCELLED', netAmount: n(x.netAmount), weight: n(x.weight), pcs: n(x.pcs), fromPin: f,
        shipKm: km.has(f + '|' + t) ? km.get(f + '|' + t)! : n(x.shipGstKm), transporterKm: x.transporterPin && t ? km.get(s(x.transporterPin) + '|' + t) ?? 0 : 0 };
    })
  };
}

// ---------------------------------------------------------------- Update Master Info

const upRow = z.object({
  id: z.coerce.number().int(),
  partyMobile: z.string().max(40).optional(), partyCity: z.string().max(80).optional(), partyEmail: z.string().max(120).optional(), partyAddress: z.string().max(400).optional(),
  partyGstin: z.string().max(20).optional(), partyState: z.string().max(4).optional(), partyPin: z.string().max(10).optional(),
  shipAddress: z.string().max(400).optional(), shipCity: z.string().max(80).optional(), shipState: z.string().max(4).optional(), shipEmail: z.string().max(120).optional(),
  shipGstin: z.string().max(20).optional(), shipPin: z.string().max(10).optional(), shipKm: z.coerce.number().int().min(0).max(4000).optional(),
  transporterId: z.coerce.number().int().nullable().optional(), vehicleNo: z.string().max(20).nullable().optional(), godownId: z.string().max(20).nullable().optional(),
  transporterGstin: z.string().max(20).optional(), transporterAddress: z.string().max(400).optional(), transporterPin: z.string().max(10).optional(),
  fromPin: z.string().max(10).optional()
});

/** old BtnUpdate_Click: for each ticked bill — the party's mobile, city, e-mail, address, pincode, GST state, GST no; the
 *  ship-to's (and its GST KM); the transpoter's address, GST no and pincode; the bill's godown, vehicle no and transpoter;
 *  and the KM between the from and the ship-to pincode in the pincode table. 'Information Update For Selected Bill.' */
export async function updateMaster(ctx: Ctx, raw: unknown) {
  requireRole(ctx, def.write, 'update e-way bill details');
  const rows = z.array(upRow).min(1, 'Please Select Bill').max(500).parse((raw as { rows?: unknown })?.rows);
  await ctx.db.transaction(async (tx) => {
    for (const r of rows) {
      const [v] = await tx.select().from(vouchers).where(and(eq(vouchers.id, r.id), eq(vouchers.companyId, ctx.companyId), eq(vouchers.type, 'SALE_BILL')));
      if (!v) throw notFound(`Bill ${r.id} not found`);
      const acc = async (id: number | null, p: { mobile?: string; city?: string; email?: string; address1?: string; gstin?: string; stateCode?: string; pincode?: string; km?: number }) => {
        if (!id) return;
        const set: Record<string, unknown> = {};
        for (const [k, val] of Object.entries(p)) if (val !== undefined && k !== 'km') set[k] = String(val).trim() || null;
        if (p.km !== undefined) set.extra = sql`coalesce(extra, '{}'::jsonb) || ${JSON.stringify({ P_GSTKM: String(p.km) })}::jsonb`;
        if (Object.keys(set).length) await tx.update(accounts).set({ ...set, updatedAt: new Date() } as never).where(eq(accounts.id, id));
      };
      await acc(v.partyId, { mobile: r.partyMobile, city: r.partyCity, email: r.partyEmail, address1: r.partyAddress, gstin: r.partyGstin?.toUpperCase(), stateCode: r.partyState, pincode: r.partyPin });
      const ship = v.deliveryPartyId ?? v.partyId;
      if (ship !== v.partyId || r.shipKm !== undefined) {
        await acc(ship, ship !== v.partyId ? { address1: r.shipAddress, city: r.shipCity, stateCode: r.shipState, email: r.shipEmail, gstin: r.shipGstin?.toUpperCase(), pincode: r.shipPin, km: r.shipKm } : { km: r.shipKm });
      }
      const trId = r.transporterId === undefined ? v.transporterId : r.transporterId;
      if (trId && (r.transporterGstin !== undefined || r.transporterAddress !== undefined || r.transporterPin !== undefined)) {
        const set: Record<string, unknown> = {};
        if (r.transporterGstin !== undefined) set.gstin = r.transporterGstin.trim().toUpperCase() || null;
        if (r.transporterAddress !== undefined) set.address = r.transporterAddress.trim() || null;
        if (r.transporterPin !== undefined) set.extra = sql`coalesce(extra, '{}'::jsonb) || ${JSON.stringify({ pincode: r.transporterPin.trim() })}::jsonb`;
        await tx.update(transporters).set({ ...set, updatedAt: new Date() } as never).where(and(eq(transporters.id, trId), eq(transporters.companyId, ctx.companyId)));
      }
      const vx = { ...((v.extra ?? {}) as Record<string, unknown>) };
      if (r.godownId !== undefined) { if (r.godownId) vx.godownCompanyId = r.godownId; else delete vx.godownCompanyId; }
      await tx.update(vouchers).set({ transporterId: trId ?? null, vehicleNo: r.vehicleNo === undefined ? v.vehicleNo : (r.vehicleNo || '').trim().toUpperCase() || null, extra: vx, updatedAt: new Date() } as never).where(eq(vouchers.id, v.id));
      const f = s(r.fromPin), t = s(r.shipPin);
      if (/^\d{6}$/.test(f) && /^\d{6}$/.test(t) && r.shipKm !== undefined) {
        await tx.execute(sql`insert into pincode_km (from_pin, to_pin, km) values (${f}, ${t}, ${r.shipKm})
          on conflict (from_pin, to_pin) do update set km = excluded.km, updated_at = now()`);
      }
    }
  });
  return { updated: rows.length, message: 'Information Update For Selected Bill.' };
}

// ---------------------------------------------------------------- the bill as the portal wants it

const UQC: Record<string, string> = { KG: 'KGS', KGS: 'KGS', KILOGRAM: 'KGS', NOS: 'NOS', NO: 'NOS', PCS: 'PCS', MTR: 'MTR', MTRS: 'MTR', METER: 'MTR', BOX: 'BOX', BOXES: 'BOX', ROL: 'ROL', ROLL: 'ROL', LTR: 'LTR', TON: 'TON', SET: 'SET', BAG: 'BAG', OTH: 'OTH' };
const params = z.object({
  subType: z.string().max(40).optional().default(''), docType: z.string().max(10).optional().default('INV'),
  transMode: z.coerce.number().int().min(1).max(4).optional().default(1), vehicleType: z.enum(['R', 'O']).optional().default('R'),
  transactionType: z.coerce.number().int().min(1).max(4).optional().default(1), viaTransporter: z.coerce.boolean().optional().default(false),
  withEwb: z.coerce.boolean().optional().default(true), supply: z.enum(['O', 'I']).optional().default('O')
});
const EWB_SUB: Record<string, number> = { Supply: 1, Import: 2, Export: 3, 'Job Work': 4, 'For Own Use': 5, 'Job Work Returns': 6, 'Sales Return': 7, Others: 8, 'SKD/CKD': 9, 'Line Sales': 10, 'Recipient Not Known': 11, 'Exhibition Or Fairs': 12 };

async function billData(ctx: Ctx, ids: number[], viaTransporter: boolean) {
  const [co] = await ctx.db.select().from(companies).where(eq(companies.id, ctx.companyId));
  if (!co) throw notFound('Company not found');
  const vs = await ctx.db.select().from(vouchers).where(and(inArray(vouchers.id, ids), eq(vouchers.companyId, ctx.companyId), eq(vouchers.type, 'SALE_BILL')));
  const out = [];
  for (const id of ids) {
    const v = vs.find((x) => x.id === id); if (!v) continue;
    const accOf = async (aid: number | null) => (aid ? (await ctx.db.select().from(accounts).where(eq(accounts.id, aid)))[0] ?? null : null);
    const party = await accOf(v.partyId); const ship = await accOf(v.deliveryPartyId ?? v.partyId);
    const tr = v.transporterId ? (await ctx.db.select().from(transporters).where(eq(transporters.id, v.transporterId)))[0] ?? null : null;
    const lines = (await ctx.db.execute<Record<string, unknown>>(sql`select l.*, i.name as "itemName" from voucher_lines l left join items i on i.id = l.item_id
      where l.voucher_id = ${id} and l.item_id is not null order by l.line_no`)).rows;
    const vx = (v.extra ?? {}) as Record<string, unknown>;
    const gd = vx.godownCompanyId ? (await ctx.db.execute<{ pin: string | null }>(sql`select extra->>'Brk_Pincode' as pin from persons where id::text = ${String(vx.godownCompanyId)}`)).rows[0]?.pin ?? null : null;
    const fromPin = viaTransporter ? s((tr?.extra as Record<string, unknown> | null)?.pincode) : s(gd) || s(co.pincode);
    const toPin = s(ship?.pincode);
    const km = fromPin && toPin ? (await ctx.db.execute<{ km: number }>(sql`select km from pincode_km where from_pin = ${fromPin} and to_pin = ${toPin}`)).rows[0]?.km : undefined;
    const distance = km !== undefined && km !== null ? n(km) : n((ship?.extra as Record<string, unknown> | null)?.P_GSTKM);
    out.push({ v, co, party, ship, tr, lines, fromPin, toPin, distance });
  }
  return out;
}
type Bill = Awaited<ReturnType<typeof billData>>[number];

/** old ValidationForBillDetails: the party's GST no and pincode, the ship-to's pincode, the KM, a vehicle no when the
 *  transpoter has no GST no, the city, each item's unit and HSN */
function validate(b: Bill): string {
  const m: string[] = [];
  if (!s(b.party?.gstin)) m.push('Enter Party Gst Tin No ');
  if (!s(b.party?.pincode)) m.push('Enter Party Pincode ');
  const pin = n(b.toPin); if (pin < 100000 || pin > 999999) m.push(' Delivery Party Pin Code must be between 100000 and 999999  ');
  if (!b.distance) m.push('Enter K.M. ');
  if (!s(b.tr?.gstin) && !s(b.v.vehicleNo)) m.push('Enter Vehical No. ');
  if (!s(b.party?.city)) m.push('Enter Sale Party City Name ');
  for (const l of b.lines) {
    if (!s(l.unit)) m.push('Select Unit For Item := ' + s(l.itemName));
    else if (!UQC[s(l.unit).toUpperCase()]) m.push('Invalid Unit For Item := ' + s(l.itemName));
    const h = s(l.hsn); if (h.length < 4 || !/^[0-9]*$/.test(h)) m.push('Invalid Hsn Code ' + s(l.itemName));
  }
  return m.join(', ');
}

/** the NIC e-invoice (IRN) JSON, schema 1.1 */
function einvoiceJson(b: Bill, p: z.infer<typeof params>) {
  const { v, co, party, ship } = b;
  const st = (x: unknown) => s(x).padStart(2, '0');
  const items = b.lines.map((l, i) => {
    const qty = n(l.weight) || n(l.qty); const taxable = n(l.taxable_amount); const disc = n(l.disc_amount);
    const tot = r2(taxable + disc);
    return { SlNo: String(i + 1), PrdDesc: s(l.itemName), IsServc: 'N', HsnCd: s(l.hsn), Qty: qty, Unit: UQC[s(l.unit).toUpperCase()] ?? 'OTH', UnitPrice: qty ? r2(tot / qty) : 0,
      TotAmt: tot, Discount: r2(disc), AssAmt: r2(taxable), GstRt: n(l.gst_rate), IgstAmt: r2(n(l.igst_amount)), CgstAmt: r2(n(l.cgst_amount)), SgstAmt: r2(n(l.sgst_amount)),
      CesRt: 0, CesAmt: 0, OthChrg: r2(n(l.tcs_amount)), TotItemVal: r2(taxable + n(l.igst_amount) + n(l.cgst_amount) + n(l.sgst_amount) + n(l.tcs_amount)) };
  });
  const sum = (k: keyof (typeof items)[number]) => r2(items.reduce((a, x) => a + (Number(x[k]) || 0), 0));
  const oth = r2(n(v.tcsAmount) - sum('OthChrg'));
  const j: Record<string, unknown> = {
    Version: '1.1',
    TranDtls: { TaxSch: 'GST', SupTyp: p.subType && p.subType !== 'Supply' ? p.subType : 'B2B', RegRev: 'N', IgstOnIntra: 'N' },
    DocDtls: { Typ: p.docType || 'INV', No: s(v.number), Dt: dmy(v.date) },
    SellerDtls: { Gstin: s(co.gstin), LglNm: s(co.legalName || co.name), Addr1: s(co.address1).slice(0, 100) || s(co.city), Loc: s(co.city), Pin: n(co.pincode), Stcd: st(co.stateCode) },
    BuyerDtls: { Gstin: s(party?.gstin), LglNm: s(party?.name), Pos: st(ship?.stateCode || party?.stateCode), Addr1: s(party?.address1).slice(0, 100) || s(party?.city), Loc: s(party?.city), Pin: n(party?.pincode), Stcd: st(party?.stateCode),
      ...(s(party?.mobile) ? { Ph: s(party?.mobile).replace(/\D/g, '').slice(-10) } : {}), ...(s(party?.email) ? { Em: s(party?.email) } : {}) },
    ItemList: items,
    ValDtls: { AssVal: sum('AssAmt'), CgstVal: sum('CgstAmt'), SgstVal: sum('SgstAmt'), IgstVal: sum('IgstAmt'), CesVal: 0, StCesVal: 0, Discount: 0, OthChrg: oth > 0 ? oth : 0,
      RndOffAmt: r2(n(v.netAmount) - (sum('AssAmt') + sum('CgstAmt') + sum('SgstAmt') + sum('IgstAmt') + sum('OthChrg') + (oth > 0 ? oth : 0))), TotInvVal: r2(n(v.netAmount)) }
  };
  if (ship && party && ship.id !== party.id) {
    j.ShipDtls = { Gstin: s(ship.gstin) || undefined, LglNm: s(ship.name), Addr1: s(v.deliveryAddress || ship.address1).slice(0, 100) || s(ship.city), Loc: s(ship.city), Pin: n(ship.pincode), Stcd: st(ship.stateCode) };
  }
  if (p.withEwb) j.EwbDtls = ewbByIrnPart(b, p);
  return j;
}
function ewbByIrnPart(b: Bill, p: z.infer<typeof params>) {
  const gst = s(b.tr?.gstin);
  return { ...(gst ? { TransId: gst } : {}), TransName: s(b.tr?.name) || undefined, Distance: b.distance, TransMode: String(p.transMode),
    ...(s(b.v.vehicleNo) ? { VehNo: s(b.v.vehicleNo).replace(/[\s-]/g, ''), VehType: p.vehicleType } : {}),
    ...(s(b.v.lrNo) ? { TransDocNo: s(b.v.lrNo), TransDocDt: dmy(b.v.lrDate) } : {}) };
}
/** the NIC e-way bill bulk JSON (version 1.0.0621) */
function ewbJson(b: Bill, p: z.infer<typeof params>) {
  const { v, co, party, ship } = b;
  const sc = (x: unknown) => n(x);
  const items = b.lines.map((l, i) => ({ itemNo: i + 1, productName: s(l.itemName), productDesc: s(l.itemName), hsnCode: n(l.hsn), quantity: n(l.weight) || n(l.qty),
    qtyUnit: UQC[s(l.unit).toUpperCase()] ?? 'OTH', taxableAmount: r2(n(l.taxable_amount)), igstRate: n(l.igst_amount) ? n(l.gst_rate) : 0,
    cgstRate: n(l.igst_amount) ? 0 : n(l.gst_rate) / 2, sgstRate: n(l.igst_amount) ? 0 : n(l.gst_rate) / 2, cessRate: 0, cessNonAdvol: 0 }));
  const mainHsn = b.lines.slice().sort((a, c) => n(c.taxable_amount) - n(a.taxable_amount))[0];
  return {
    userGstin: s(co.gstin), supplyType: p.supply, subSupplyType: EWB_SUB[p.subType] ?? 1, subSupplyDesc: '', docType: p.docType || 'INV', docNo: s(v.number), docDate: dmy(v.date),
    transType: p.transactionType, fromGstin: s(co.gstin), fromTrdName: s(co.legalName || co.name), fromAddr1: s(co.address1).slice(0, 120), fromAddr2: s(co.address2).slice(0, 120), fromPlace: s(co.city),
    fromPincode: n(b.fromPin), fromStateCode: sc(co.stateCode), actualFromStateCode: sc(co.stateCode),
    toGstin: s(party?.gstin) || 'URP', toTrdName: s(party?.name), toAddr1: s(v.deliveryAddress || ship?.address1).slice(0, 120), toAddr2: '', toPlace: s(ship?.city), toPincode: n(b.toPin),
    toStateCode: sc(party?.stateCode), actualToStateCode: sc(ship?.stateCode || party?.stateCode),
    totalValue: r2(n(v.taxableAmount)), cgstValue: r2(n(v.cgstAmount)), sgstValue: r2(n(v.sgstAmount)), igstValue: r2(n(v.igstAmount)), cessValue: 0, TotNonAdvolVal: 0,
    OthValue: r2(n(v.tcsAmount) + n(v.roundOff) + n(v.addLess)), totInvValue: r2(n(v.netAmount)),
    transMode: p.transMode, transDistance: b.distance, transporterName: s(b.tr?.name), transporterId: s(b.tr?.gstin), transDocNo: s(v.lrNo), transDocDate: dmy(v.lrDate),
    vehicleNo: s(v.vehicleNo).replace(/[\s-]/g, ''), vehicleType: p.vehicleType, mainHsnCode: n(mainHsn?.hsn), itemList: items
  };
}

const exportSchema = z.object({ kind: z.enum(['ewaybill', 'einvoice', 'einvoice-ewb']), ids: z.array(z.coerce.number().int()).min(1, 'Please Select Bill').max(500) }).merge(params);

/** the Export Json menu: Export Eway Bill Json / Export Einvoice Json / Export Einvoice Base Eway Bill Json, for the ticked
 *  bills; a bill with errors is left out and its Error Message given back */
export async function exportJson(ctx: Ctx, raw: unknown) {
  const q = exportSchema.parse(raw);
  const bills = await billData(ctx, q.ids, q.viaTransporter);
  const errors: { id: number; number: string; error: string }[] = []; const ok: Bill[] = [];
  for (const b of bills) {
    if (b.v.status === 'CANCELLED') { errors.push({ id: b.v.id, number: b.v.number, error: 'Einvoice Is Cancled By User, Can Not Export it. Bill No' + b.v.number }); continue; }
    if (q.kind === 'einvoice-ewb' && !s(b.v.irn)) { errors.push({ id: b.v.id, number: b.v.number, error: 'Please Generate E-Invoice Bill For :' + b.v.number }); continue; }
    const e = validate(b); if (e) { errors.push({ id: b.v.id, number: b.v.number, error: e }); continue; }
    ok.push(b);
  }
  const json = q.kind === 'ewaybill' ? { version: '1.0.0621', billLists: ok.map((b) => ewbJson(b, q)) }
    : q.kind === 'einvoice' ? ok.map((b) => einvoiceJson(b, q))
    : ok.map((b) => ({ Irn: s(b.v.irn), ...ewbByIrnPart(b, q) }));
  return { json, count: ok.length, errors };
}

// ---------------------------------------------------------------- Auto Update From Excel

const xlRow = z.object({ docNo: z.string().max(60), docDate: z.string().max(20).optional().default(''), ewbNo: z.string().max(20).optional().default(''),
  ewbDate: z.string().max(30).optional().default(''), irn: z.string().max(80).optional().default(''), ackNo: z.string().max(30).optional().default(''), ackDate: z.string().max(30).optional().default('') });
const isoOf = (t: string) => { const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(t.trim()); if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; const i = /^(\d{4})-(\d{2})-(\d{2})/.exec(t.trim()); return i ? i[0] : ''; };

/** old UpdateDbWithEwayBillNo / UpdateMutipleEwayBill: the portal's Excel (Doc.No, Doc.Date, EWB No — or the e-invoice
 *  download's IRN, Ack No, Ack Date) written on the sale bill of that number and date */
export async function importNumbers(ctx: Ctx, raw: unknown) {
  requireRole(ctx, def.write, 'update e-way bill numbers');
  const rows = z.array(xlRow).min(1, 'Nothing to update in the sheet').max(5000).parse((raw as { rows?: unknown })?.rows);
  let updated = 0; const missing: string[] = [];
  for (const r of rows) {
    const no = r.docNo.trim(); if (!no) continue;
    const d = isoOf(r.docDate);
    const found = await ctx.db.select({ id: vouchers.id, extra: vouchers.extra }).from(vouchers)
      .where(and(eq(vouchers.companyId, ctx.companyId), eq(vouchers.type, 'SALE_BILL'), eq(vouchers.number, no), ...(d ? [eq(vouchers.date, d)] : [])));
    if (found.length !== 1) { missing.push(no); continue; }
    const set: Record<string, unknown> = { updatedAt: new Date() };
    const ewb = r.ewbNo.replace(/\D/g, ''); if (ewb) { set.ewbNo = ewb; set.ewbStatus = 'GENERATED'; const ed = isoOf(r.ewbDate); if (ed) set.ewbDate = new Date(ed); }
    if (r.irn.trim()) { set.irn = r.irn.trim(); if (r.ackNo.trim()) set.ackNo = r.ackNo.trim(); const ad = isoOf(r.ackDate); if (ad) set.ackDate = new Date(ad); }
    if (Object.keys(set).length === 1) continue;
    await ctx.db.update(vouchers).set(set as never).where(eq(vouchers.id, found[0].id));
    updated++;
  }
  return { updated, missing, message: updated ? (rows.some((x) => x.irn) ? 'EInvoice Bill Updated in bill successfully.' : 'Eway Bill Updated in bill successfully.') : 'Nothing updated' };
}

// ---------------------------------------------------------------- Close Eway Bill

/** old FrmCloseEwayBill → UpdateMutipleEwayBillCloserDt: the closing date and remark kept on each ticked bill that has
 *  an e-way bill no */
export async function closeEwb(ctx: Ctx, raw: unknown) {
  requireRole(ctx, def.write, 'close e-way bills');
  const q = z.object({ ids: z.array(z.coerce.number().int()).min(1, 'Please Select Entry'), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), remark: z.string().max(200).optional().default('') }).parse(raw);
  const vs = await ctx.db.select().from(vouchers).where(and(inArray(vouchers.id, q.ids), eq(vouchers.companyId, ctx.companyId), eq(vouchers.type, 'SALE_BILL')));
  let n0 = 0;
  for (const v of vs) {
    if (!s(v.ewbNo)) continue;
    await ctx.db.update(vouchers).set({ extra: { ...((v.extra ?? {}) as Record<string, unknown>), ewbCloserDt: q.date, ewbCloserRmk: q.remark }, updatedAt: new Date() } as never).where(eq(vouchers.id, v.id));
    n0++;
  }
  return { closed: n0 };
}

// ---------------------------------------------------------------- live filing (TaxPro GSP, decrypted API)

/** the company's e-invoice / e-way bill API user (old CompanyMst EwayBillUserName / EwayBillUserPassword), kept on the
 *  server; the password is never sent back */
export async function settings(ctx: Ctx) {
  const [co] = await ctx.db.select().from(companies).where(eq(companies.id, ctx.companyId));
  const x = (co?.extra ?? {}) as Record<string, unknown>;
  return { apiUser: s(x.einvApiUser), hasPassword: !!s(x.einvApiPassword), gstin: s(co?.gstin), pincode: s(co?.pincode), taxproReady: !!(process.env.TAXPRO_ASPID && process.env.TAXPRO_PASSWORD), sandbox: process.env.TAXPRO_SANDBOX === '1' };
}
export async function saveSettings(ctx: Ctx, raw: unknown) {
  requireRole(ctx, ['ADMIN'], 'change the e-invoice API user');
  const q = z.object({ apiUser: z.string().trim().max(60), apiPassword: z.string().max(100).optional() }).parse(raw);
  const [co] = await ctx.db.select().from(companies).where(eq(companies.id, ctx.companyId));
  const x: Record<string, unknown> = { ...((co?.extra ?? {}) as Record<string, unknown>), einvApiUser: q.apiUser };
  if (q.apiPassword) x.einvApiPassword = q.apiPassword;
  await ctx.db.update(companies).set({ extra: x, updatedAt: new Date() } as never).where(eq(companies.id, ctx.companyId));
  return settings(ctx);
}

const TOKENS = new Map<string, { token: string; till: number }>();
async function taxpro(ctx: Pick<Ctx, 'db' | 'companyId'>) {
  const aspid = process.env.TAXPRO_ASPID, password = process.env.TAXPRO_PASSWORD;
  if (!aspid || !password) throw unprocessable('TaxPro is not set up on the server (TAXPRO_ASPID / TAXPRO_PASSWORD). Use Export Json and upload it on the portal.');
  const [co] = await ctx.db.select().from(companies).where(eq(companies.id, ctx.companyId));
  const x = (co?.extra ?? {}) as Record<string, unknown>;
  const user = s(x.einvApiUser), pwd = s(x.einvApiPassword), gstin = s(co?.gstin);
  if (!user || !pwd) throw unprocessable('Please Enter Id/Password..');
  if (!gstin) throw unprocessable('Enter Company Gst Tin no.');
  const base = (process.env.TAXPRO_BASE || (process.env.TAXPRO_SANDBOX === '1' ? 'https://gstsandbox.charteredinfo.com' : 'https://einvapi.charteredinfo.com')).replace(/\/$/, '');
  const qs = (o: Record<string, string>) => new URLSearchParams(o).toString();
  const call = async (path: string, query: Record<string, string>, body?: unknown) => {
    const res = await fetch(`${base}${path}?${qs(query)}`, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const t = await res.text(); let j: Record<string, unknown>;
    try { j = JSON.parse(t); } catch { throw unprocessable(`TaxPro: ${res.status} ${t.slice(0, 200)}`); }
    return j;
  };
  const errOf = (j: Record<string, unknown>) => {
    const e = (j.ErrorDetails ?? j.error ?? j.ErrorMessage) as unknown;
    if (Array.isArray(e)) return e.map((x: Record<string, unknown>) => `${s(x.ErrorCode)} ${s(x.ErrorMessage)}`.trim()).join('; ');
    return typeof e === 'object' && e ? s((e as Record<string, unknown>).message ?? JSON.stringify(e)) : s(e) || 'Rejected';
  };
  const token = async () => {
    const k = `${gstin}|${user}`; const c = TOKENS.get(k); if (c && c.till > Date.now()) return c.token;
    const j = await call('/eivital/dec/v1.04/auth', { aspid, password, Gstin: gstin, user_name: user, eInvPwd: pwd });
    const d = (j.Data ?? {}) as Record<string, unknown>;
    if (n(j.Status) !== 1 || !s(d.AuthToken)) throw unprocessable('TaxPro login: ' + errOf(j));
    TOKENS.set(k, { token: s(d.AuthToken), till: Date.now() + 5 * 3600 * 1000 }); return s(d.AuthToken);
  };
  const base0 = () => ({ aspid, password, Gstin: gstin, user_name: user });
  return {
    async irn(body: unknown) { const j = await call('/eicore/dec/v1.03/Invoice', { ...base0(), AuthToken: await token(), QrCodeSize: '250' }, body); if (n(j.Status) !== 1) throw new Error(errOf(j)); return (j.Data ?? {}) as Record<string, unknown>; },
    /** the GST portal's record of a GSTIN (e-invoice master API): legal / trade name, address, status */
    async gstin(no: string) { const j = await call('/eivital/dec/v1.03/Master/gstin', { ...base0(), AuthToken: await token(), param1: no }); if (n(j.Status) !== 1) throw new Error(errOf(j)); return (j.Data ?? {}) as Record<string, unknown>; },
    async ewbByIrn(body: unknown) { const j = await call('/eiewb/dec/v1.03/ewaybill', { ...base0(), AuthToken: await token() }, body); if (n(j.Status) !== 1) throw new Error(errOf(j)); return (j.Data ?? {}) as Record<string, unknown>; },
    async ewb(body: unknown) {
      const q0 = { aspid, password, gstin, username: user, ewbpwd: pwd };
      const a = await call('/v1.03/dec/auth', { action: 'ACCESSTOKEN', ...q0 });
      const at = s(a.authtoken ?? a.AuthToken); if (!at) throw new Error('TaxPro e-way bill login: ' + errOf(a));
      const j = await call('/v1.03/dec/ewayapi', { action: 'GENEWAYBILL', aspid, password, gstin, username: user, authtoken: at }, body);
      if (!s(j.ewayBillNo)) throw new Error(errOf(j)); return j;
    }
  };
}
const tsOf = (t: unknown) => { const x = s(t); const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(x) || null; if (m) return new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? '00'}+05:30`);
  const d = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{1,2}):(\d{2})(?::(\d{2}))? ?(AM|PM)?/i.exec(x); if (d) { let h = n(d[4]); if (d[7]) { const pm = d[7].toUpperCase() === 'PM'; if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; } return new Date(`${d[3]}-${d[2]}-${d[1]}T${String(h).padStart(2, '0')}:${d[5]}:${d[6] ?? '00'}+05:30`); }
  return null; };

/** the screen's buttons: E-Invoice Json (IRN, with the e-way bill when Make Eway Bill With Einvoice), E-Invoice Eway Bill
 *  Json (the e-way bill on a bill's IRN), Upload Eway Bill (EWAYBILL) — each ticked bill filed live through TaxPro, its
 *  numbers saved on it; a bill that fails keeps its Error Message */
export async function file(ctx: Ctx, raw: unknown) {
  requireRole(ctx, def.write, 'file e-invoices and e-way bills');
  const q = exportSchema.parse(raw);
  const tp = await taxpro(ctx);
  const bills = await billData(ctx, q.ids, q.viaTransporter);
  const res: { id: number; number: string; ok: boolean; error?: string; irn?: string; ewbNo?: string }[] = [];
  for (const b of bills) {
    const id = b.v.id, no = b.v.number;
    if (b.v.status === 'CANCELLED') { res.push({ id, number: no, ok: false, error: 'Einvoice Is Cancled By User, Can Not Export it. Bill No' + no }); continue; }
    const e = validate(b); if (e) { res.push({ id, number: no, ok: false, error: e }); continue; }
    try {
      if (q.kind === 'einvoice') {
        if (s(b.v.irn)) { res.push({ id, number: no, ok: false, error: 'IRN already generated' }); continue; }
        const d = await tp.irn(einvoiceJson(b, q));
        const set: Record<string, unknown> = { irn: s(d.Irn), ackNo: s(d.AckNo), ackDate: tsOf(d.AckDt), updatedAt: new Date(), extra: { ...((b.v.extra ?? {}) as Record<string, unknown>), signedQr: s(d.SignedQRCode).slice(0, 4000) } };
        if (s(d.EwbNo)) { set.ewbNo = s(d.EwbNo); set.ewbDate = tsOf(d.EwbDt); set.ewbValidTill = tsOf(d.EwbValidTill); set.ewbStatus = 'GENERATED'; }
        await ctx.db.update(vouchers).set(set as never).where(eq(vouchers.id, id));
        res.push({ id, number: no, ok: true, irn: s(d.Irn), ewbNo: s(d.EwbNo) || undefined });
      } else if (q.kind === 'einvoice-ewb') {
        if (!s(b.v.irn)) { res.push({ id, number: no, ok: false, error: 'Please Generate E-Invoice Bill For :' + no }); continue; }
        if (s(b.v.ewbNo)) { res.push({ id, number: no, ok: false, error: 'Eway Bill already generated' }); continue; }
        const d = await tp.ewbByIrn({ Irn: s(b.v.irn), ...ewbByIrnPart(b, q) });
        await ctx.db.update(vouchers).set({ ewbNo: s(d.EwbNo), ewbDate: tsOf(d.EwbDt), ewbValidTill: tsOf(d.EwbValidTill), ewbStatus: 'GENERATED', updatedAt: new Date() } as never).where(eq(vouchers.id, id));
        res.push({ id, number: no, ok: true, ewbNo: s(d.EwbNo) });
      } else {
        if (s(b.v.ewbNo)) { res.push({ id, number: no, ok: false, error: 'Eway Bill already generated' }); continue; }
        const d = await tp.ewb(ewbJson(b, q));
        await ctx.db.update(vouchers).set({ ewbNo: s(d.ewayBillNo), ewbDate: tsOf(d.ewayBillDate), ewbValidTill: tsOf(d.validUpto), ewbStatus: 'GENERATED', updatedAt: new Date() } as never).where(eq(vouchers.id, id));
        res.push({ id, number: no, ok: true, ewbNo: s(d.ewayBillNo) });
      }
    } catch (err) { res.push({ id, number: no, ok: false, error: (err as Error).message }); }
  }
  return res;
}

/** GSTIN details for the Customer app's KYC form, through the company's TaxPro e-invoice user */
export async function gstinDetails(db: Ctx['db'], companyId: number, gstin: string) {
  const tp = await taxpro({ db, companyId });
  let d: Record<string, unknown>;
  try { d = await tp.gstin(gstin); } catch (e) { throw unprocessable(`GST portal: ${(e as Error).message}`); }
  const address = [d.AddrBno, d.AddrFlno, d.AddrBnm, d.AddrSt, d.AddrLoc].map(s).filter(Boolean).join(', ');
  return { gstin, legalName: s(d.LegalName) || null, tradeName: s(d.TradeName) || null, address: address || null, city: s(d.AddrLoc) || null,
    pincode: d.AddrPncd ? String(d.AddrPncd) : null, stateCode: d.StateCode ? String(d.StateCode).padStart(2, '0') : null, status: s(d.Status) || null,
    blocked: s(d.BlkStatus).toUpperCase() === 'B', type: s(d.TxpType) || null };
}
