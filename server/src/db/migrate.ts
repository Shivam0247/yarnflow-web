/** Applies the SQL migrations in /drizzle. Usage: npm run db:migrate */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb } from './index.js';

export async function runMigrations(url?: string) {
  const { db, pool } = createDb(url);
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../drizzle');
  const applied = async () => Number((await pool.query(`select count(*)::int as n from drizzle.__drizzle_migrations`).catch(() => ({ rows: [{ n: 0 }] }))).rows[0].n);
  const before = await applied();
  await migrate(db, { migrationsFolder: dir });
  // new migrations can add indexes on expressions (e.g. extra->>'orderCode'): Postgres has no statistics for those
  // until the table is analysed, and without them it may read a whole table instead of the index
  if ((await applied()) > before) await pool.query('ANALYZE');
  await pool.end();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  runMigrations()
    .then(() => console.log('✓ migrations applied'))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
