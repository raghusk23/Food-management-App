import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export function hasPostgresConfig(): boolean {
  return Boolean(
    process.env['DATABASE_URL']?.trim() ||
      (process.env['SQL_HOST']?.trim() && process.env['SQL_DB_NAME']?.trim()),
  );
}

export const createPool = () => {
  if (!hasPostgresConfig()) {
    return null;
  }
  if (!global._postgresPool) {
    const connectionString = process.env['DATABASE_URL']?.trim();
    global._postgresPool = new Pool(
      connectionString
        ? {
            connectionString,
            max: 10,
            connectionTimeoutMillis: 15000,
          }
        : {
            host: process.env['SQL_HOST'],
            user: process.env['SQL_USER'],
            password: process.env['SQL_PASSWORD'],
            database: process.env['SQL_DB_NAME'],
            max: 10,
            connectionTimeoutMillis: 15000,
          },
    );

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = pool ? drizzle(pool, { schema }) : (null as unknown as ReturnType<typeof drizzle<typeof schema>>);
export { pool };
