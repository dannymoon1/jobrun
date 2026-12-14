import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

function create() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
  return drizzle(pool, { schema, casing: "snake_case" });
}

export type DB = ReturnType<typeof create>;
/** A transaction handle has the same query API as the db. */
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

const g = globalThis as unknown as { __db?: DB };
export const db: DB = g.__db ?? create();
if (process.env.NODE_ENV !== "production") g.__db = db;

export { schema };
