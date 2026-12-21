/**
 * User rights as the old FormPermission: per menu (old FormMst id) Show / Add / Edit / Delete / Print / Approve.
 * An ADMIN has every right (old "User Roll Admin"). A user with rights set is held to them; a user with none set
 * (made here before rights were given) works by role.
 */
import { and, eq } from 'drizzle-orm';
import { userPermissions } from '../db/schema.js';
import { forbidden } from '../lib/errors.js';
import type { Tx } from '../db/index.js';
import { FORMS } from './forms.js';
import { z } from 'zod';
import { auditLogs, users } from '../db/schema.js';
import { notFound } from '../lib/errors.js';
import { requireRole, type Ctx } from './context.js';

export type Right = 'show' | 'add' | 'edit' | 'delete' | 'print' | 'approve';
const COL: Record<Right, keyof typeof userPermissions.$inferSelect> = { show: 'canShow', add: 'canAdd', edit: 'canEdit', delete: 'canDelete', print: 'canPrint', approve: 'canApprove' };
const MSG: Record<Right, string> = { show: 'Show', add: 'Add', edit: 'Edit', delete: 'Delete', print: 'Print', approve: 'Approve' };

/** the old menu of a document (by its form / Ftype) */
export function formOfDoc(type: string, subtype?: string | null): number | null {
  const s = String(subtype || '');
  if (type === 'RECEIPT') return ({ CASHREC: 24, BANKRECON: 290, CASHRECON: 292, BANKRECOPN: 256 } as Record<string, number>)[s] ?? 20;
  if (type === 'PAYMENT') return ({ CASHPAY: 25, BANKPAYON: 291, CASHPAYON: 293, BANKPAYOPN: 255 } as Record<string, number>)[s] ?? 21;
  return ({ SALE_BILL: 18, SALE_RETURN: 19, PURCHASE_BILL: 16, PURCHASE_RETURN: 17, RECEIPT_RETURN: 22, PAYMENT_RETURN: 23, JOURNAL: 26, CONTRA: 26, DEBIT_NOTE: 28,
    CREDIT_NOTE: 29, GENERAL_PURCHASE: 51, GENERAL_SALE: 52, GENERAL_PURCHASE_RETURN: 92, GENERAL_SALE_RETURN: 526, SALES_ORDER: 86, PURCHASE_ORDER: 88, DISPATCH_SCHEDULE: 288, PENDING_ADJUSTMENT: 453, INTEREST_DEBIT_NOTE: 322 } as Record<string, number>)[type] ?? null;
}
/** the old menu of a master (by its slug here) */
export const MASTER_FORM: Record<string, number> = {
  accounts: 1, items: 2, groups: 4, 'item-groups': 5, units: 6, brokers: 10, 'party-groups': 11, narrations: 12, godowns: 13, 'item-main-groups': 14, collectors: 27,
  branches: 41, 'cost-centers': 42, books: 50, transporters: 60, tds: 62, block: 63, opening: 64, vehicles: 65, 'tax-slabs': 67, merges: 72, lots: 73, twists: 75, grades: 76,
  areas: 277, cities: 278, states: 279, countries: 280, 'item-opening': 281, designs: 282, brands: 283, 'partner-ratio': 360, 'company-godowns': 468, 'item-rates': 592
};
export const formName = (code: number) => FORMS.find((f) => f.id === code)?.name ?? `menu ${code}`;

type C = { db: Tx; userId: number; role: string };
export async function rightsOf(db: Tx, userId: number) {
  const rows = await db.select().from(userPermissions).where(eq(userPermissions.userId, userId));
  const m: Record<number, string> = {};
  for (const r of rows) m[r.formCode] = (r.canShow ? 'S' : '') + (r.canAdd ? 'A' : '') + (r.canEdit ? 'E' : '') + (r.canDelete ? 'D' : '') + (r.canPrint ? 'P' : '') + (r.canApprove ? 'R' : '');
  return rows.length ? m : null;
}

export async function assertRight(ctx: C, form: number | null | undefined, right: Right) {
  if (!form || ctx.role === 'ADMIN') return;
  const any = await ctx.db.select({ f: userPermissions.formCode }).from(userPermissions).where(eq(userPermissions.userId, ctx.userId)).limit(1);
  if (!any.length) return;
  const [r] = await ctx.db.select().from(userPermissions).where(and(eq(userPermissions.userId, ctx.userId), eq(userPermissions.formCode, form)));
  if (!r || !r[COL[right]]) throw forbidden(`You Don't Have ${MSG[right]} Permission In ${formName(form)}...!!!`);
}

/* ---------------------------------------------------------------- User Management (old FrmUserManagment) */

/** every menu with the user's rights (none set = every box empty) */
export async function userRights(ctx: Ctx, userId: number) {
  requireRole(ctx, ['ADMIN'], 'manage users');
  const [u] = await ctx.db.select({ id: users.id }).from(users).where(eq(users.id, userId));
  if (!u) throw notFound('User');
  const rows = await ctx.db.select().from(userPermissions).where(eq(userPermissions.userId, userId));
  const m = new Map(rows.map((r) => [r.formCode, r]));
  return {
    set: rows.length > 0,
    forms: FORMS.map((f) => { const r = m.get(f.id); return { id: f.id, name: f.name, type: f.type, show: !!r?.canShow, add: !!r?.canAdd, edit: !!r?.canEdit, delete: !!r?.canDelete, print: !!r?.canPrint, approve: !!r?.canApprove }; })
  };
}

const saveSchema = z.object({ forms: z.array(z.object({ id: z.number().int(), show: z.boolean(), add: z.boolean(), edit: z.boolean(), delete: z.boolean(), print: z.boolean(), approve: z.boolean() })).max(1000) });
export async function saveUserRights(ctx: Ctx, userId: number, raw: unknown) {
  requireRole(ctx, ['ADMIN'], 'manage users');
  const q = saveSchema.parse(raw);
  const [u] = await ctx.db.select({ id: users.id, email: users.email }).from(users).where(eq(users.id, userId));
  if (!u) throw notFound('User');
  const known = new Set(FORMS.map((f) => f.id));
  await ctx.db.transaction(async (tx) => {
    await tx.delete(userPermissions).where(eq(userPermissions.userId, userId));
    const rows = q.forms.filter((f) => known.has(f.id) && (f.show || f.add || f.edit || f.delete || f.print || f.approve))
      .map((f) => ({ userId, formCode: f.id, canShow: f.show, canAdd: f.add, canEdit: f.edit, canDelete: f.delete, canPrint: f.print, canApprove: f.approve }));
    if (rows.length) await tx.insert(userPermissions).values(rows);
    await tx.insert(auditLogs).values({ companyId: ctx.companyId, userId: ctx.userId, entity: 'users', entityId: userId, action: 'UPDATE', summary: `User ${u.email} rights saved (${rows.length} menus)` });
  });
  return { message: 'Save Successfully...' };
}
