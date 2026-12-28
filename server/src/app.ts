import { bump, bumpChan, mastersVersion } from './lib/cache.js';
/**
 * Fastify application. `buildApp` is used by the server and by the tests
 * (which talk to it with app.inject — no network).
 *
 * Every /api request (except login & health) needs:
 *   Authorization: Bearer <token>
 *   X-Company-Id:  <company id>      (company the user has access to)
 *   X-FY-Id:       <financial year>  (optional — defaults to the latest FY)
 */
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import jwt from '@fastify/jwt';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import { and, desc, eq, sql } from 'drizzle-orm';
import { ZodError } from 'zod';
import { config } from './config.js';
import type { Db } from './db/index.js';
import { companies, financialYears, userCompanies, users } from './db/schema.js';
import { AppError, badRequest, forbidden, notFound, unauthorized } from './lib/errors.js';
import { periodOf, type Ctx, type Role } from './services/context.js';
import { registerRoutes } from './routes/index.js';
import { registerAppRoutes } from './routes/apps.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** filled by the auth hook */
    auth?: { userId: number; role: Role };
  }
}
declare module '@fastify/jwt' {
  interface FastifyJWT {
    /** staff: { sub, role }; Customer app: { kind: 'customer', mobile } (sub 0) */
    payload: { sub: number; role: Role; kind?: 'customer'; mobile?: string; app?: 'sales'; sid?: number };
    user: { sub: number; role: Role; kind?: 'customer'; mobile?: string; app?: 'sales'; sid?: number };
  }
}

export interface AppDeps {
  db: Db;
  logger?: boolean;
}

export async function buildApp({ db, logger = false }: AppDeps) {
  // behind the HTTPS proxy (Caddy) the visitor's address comes in X-Forwarded-For: trusted for that one hop only
  const app = Fastify({ logger: logger ? { level: 'info' } : false, ajv: { customOptions: { coerceTypes: true } }, trustProxy: config.trustProxy });
  await app.register(cors, { origin: config.corsOrigin, credentials: true });
  await app.register(jwt, { secret: config.jwtSecret, sign: { expiresIn: config.jwtExpiresIn } });
  // uploaded documents: one file a request, at most 15 MB (more is refused before it is read in full)
  await app.register(multipart, { limits: { fileSize: 15 * 1024 * 1024, files: 1, fields: 5, fieldSize: 1000 } });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ZodError) {
      const fields = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
      return reply.status(422).send({ error: { code: 'VALIDATION', message: fields[0] ? `${fields[0].path || 'input'}: ${fields[0].message}` : 'Invalid input', fields } });
    }
    if (err instanceof AppError) return reply.status(err.status).send({ error: { code: err.code, message: err.message, details: err.details } });
    const pg = err as unknown as { code?: string; detail?: string };
    if (pg.code === '23505') return reply.status(409).send({ error: { code: 'CONFLICT', message: 'Duplicate value: ' + (pg.detail ?? 'already exists') } });
    if (pg.code === '23503') return reply.status(409).send({ error: { code: 'CONFLICT', message: 'Record is in use by other data' } });
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) app.log.error(err);
    return reply.status(status).send({ error: { code: status >= 500 ? 'INTERNAL' : 'BAD_REQUEST', message: status >= 500 ? 'Something went wrong on the server' : (err as Error).message } });
  });

  /** verify the bearer token; role is re-read from the DB so changes apply immediately */
  const authenticate = async (req: FastifyRequest) => {
    try {
      await req.jwtVerify();
    } catch {
      throw unauthorized();
    }
    // a Customer app sign-in never opens the ERP
    if (req.user.kind === 'customer' || !Number.isInteger(req.user.sub) || req.user.sub <= 0) throw unauthorized();
    const [u] = await db.select({ id: users.id, role: users.role, isActive: users.isActive }).from(users).where(eq(users.id, req.user.sub));
    if (!u || !u.isActive) throw unauthorized('Account disabled');
    req.auth = { userId: u.id, role: u.role as Role };
  };

  /** company + financial-year scope for the request */
  const scope = async (req: FastifyRequest): Promise<Omit<Ctx, 'db'>> => {
    if (!req.auth) await authenticate(req);
    const companyId = Number(req.headers['x-company-id']);
    if (!companyId) throw badRequest('Missing X-Company-Id header');
    const [link] = await db.select().from(userCompanies).where(and(eq(userCompanies.userId, req.auth!.userId), eq(userCompanies.companyId, companyId)));
    if (!link) throw forbidden('You do not have access to this company');
    let fyId = Number(req.headers['x-fy-id']);
    let fyStart: string;
    if (fyId) {
      const [fy] = await db.select().from(financialYears).where(and(eq(financialYears.id, fyId), eq(financialYears.companyId, companyId)));
      if (!fy) throw notFound('Financial year');
      fyStart = fy.startDate;
    } else {
      // default: the year that contains today, else the latest year
      const today = new Date().toISOString().slice(0, 10);
      const [fy] = await db.select().from(financialYears).where(eq(financialYears.companyId, companyId))
        .orderBy(sql`(${financialYears.startDate} <= ${today} and ${financialYears.endDate} >= ${today}) desc`, desc(financialYears.startDate)).limit(1);
      if (!fy) throw notFound('Financial year');
      fyId = fy.id;
      fyStart = fy.startDate;
    }
    const [co] = await db.select({ mc: companies.masterCompanyId }).from(companies).where(eq(companies.id, companyId));
    const mcId = co?.mc ?? companyId;
    return { userId: req.auth!.userId, role: req.auth!.role, companyId, fyId, mcId, period: periodOf(fyStart) };
  };

  /** run a handler with a read context */
  const read = <T>(fn: (ctx: Ctx, req: FastifyRequest) => Promise<T>) => async (req: FastifyRequest) => fn({ ...(await scope(req)), db }, req);
  // every answer says which version of the master lists is current, so the browser knows when to refresh them
  app.addHook('onSend', async (req, reply, payload) => { if (req.url.startsWith('/api/')) reply.header('x-masters-version', mastersVersion()); return payload; });

  /** writes that change documents or messages only, never a master list */
  /** writes that never change stock: everything else is taken to (purchases, dispatches, returns, sales, stock
   *  lock / clear, masters, imports …) */
  const NO_STOCK = /^\/api\/(vouchers\/(receipts|payments|journals|contras|debit-notes|credit-notes|receipt-returns|payment-returns|interest-debit-notes|pending-adjustments|opening-balances|general-[a-z-]+|bank-[a-z-]+|cash-[a-z-]+)|eway-bills|eway-screen|bank-reco|email|whatsapp|share|assistant|auth|users|settings|saved-queries|report-designs|payment-followups|transaction-lock)(\/|\?|$)/;
  const DOC_ONLY = /^\/api\/(vouchers|eway-bills|bank-reco|email|whatsapp|share|assistant|auth)(\/|\?|$)/;
  /** run a handler inside one database transaction */
  const write = <T>(fn: (ctx: Ctx, req: FastifyRequest) => Promise<T>, status = 200) => async (req: FastifyRequest, reply: FastifyReply) => {
    const s = await scope(req);
    const out = await db.transaction(async (tx) => fn({ ...s, db: tx }, req));
    // something changed: remembered lists and figures are worked out again. Document-only writes leave the
    // master lists (parties, items, brokers…) as they are, so entry screens do not re-download them after every save.
    bump(!DOC_ONLY.test(req.url));
    // stock lists (pending purchase stock, sold / unsold) are kept until something that moves stock is saved
    if (!NO_STOCK.test(req.url)) bumpChan('stock');
    reply.status(status);
    return out;
  };

  app.get('/api/health', async () => {
    await db.execute('select 1' as never);
    return { ok: true, service: 'yarnflow-api', time: new Date().toISOString() };
  });

  await registerRoutes(app, { db, authenticate, scope, read, write });
  await registerAppRoutes(app, { db, authenticate, scope, read, write });
  app.setNotFoundHandler((req, reply) => reply.status(404).send({ error: { code: 'NOT_FOUND', message: `No route ${req.method} ${req.url}` } }));
  return app;
}

export type RouteKit = {
  db: Db;
  authenticate: (req: FastifyRequest) => Promise<void>;
  scope: (req: FastifyRequest) => Promise<Omit<Ctx, 'db'>>;
  read: <T>(fn: (ctx: Ctx, req: FastifyRequest) => Promise<T>) => (req: FastifyRequest) => Promise<T>;
  write: <T>(fn: (ctx: Ctx, req: FastifyRequest) => Promise<T>, status?: number) => (req: FastifyRequest, reply: FastifyReply) => Promise<T>;
};
