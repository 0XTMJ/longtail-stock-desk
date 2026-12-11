import "server-only";
import { Pool, types } from "pg";

// numeric -> number (amounts are display-only here; raw integer amounts stay in Postgres)
types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
// bigint -> number (ids and counts fit comfortably)
types.setTypeParser(20, (v) => (v === null ? null : Number(v)));

const g = globalThis as unknown as { __pg?: Pool };
export const pool: Pool =
  g.__pg ?? (g.__pg = new Pool({ connectionString: process.env.DATABASE_URL, max: 6, statement_timeout: 20000 }));

export async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const r = await pool.query(sql, params);
  return r.rows as T[];
}

export async function q1<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q<T>(sql, params);
  return rows[0] ?? null;
}
