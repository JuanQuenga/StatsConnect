import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { Env } from "../src/env.ts";

/** The parts of D1 the site uses, backed by Node's own SQLite and the real migration. */
export function testEnv(): { env: Env; sql: DatabaseSync } {
  const sql = new DatabaseSync(":memory:");
  sql.exec(readFileSync(`${import.meta.dirname}/../migrations/0001_init.sql`, "utf8"));
  const prepare = (text: string, params: SQLInputValue[] = []) => ({
    bind: (...values: SQLInputValue[]) => prepare(text, values),
    first: async () => sql.prepare(text).get(...params) ?? null,
    all: async () => ({ results: sql.prepare(text).all(...params) }),
    run: async () => void sql.prepare(text).run(...params),
  });
  return { env: { DB: { prepare } } as unknown as Env, sql };
}
