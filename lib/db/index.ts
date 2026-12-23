import { existsSync, readFileSync, unlinkSync, writeFileSync } from "fs";
import { mkdir } from "fs/promises";
import path from "path";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { dataDir as getDataDir } from "../paths";
import { MIGRATIONS } from "./migrations";
import * as schema from "./schema";

export { schema };

type Db = ReturnType<typeof drizzlePglite<typeof schema>>;

// Kept on globalThis so dev-mode hot reload doesn't open a second database.
// `__socialHubMigrated` remembers which migration list ran on that connection: when an update
// adds a migration while the server keeps running, the next request runs it (no restart needed).
const g = globalThis as unknown as {
  __socialHubDbV2?: Promise<Db>;
  __socialHubMigrated?: string;
  __socialHubMigrating?: Promise<void>;
};

const migrationKey = () => MIGRATIONS.map((m) => m.id).join(",");

/** Run every migration that hasn't run yet, each in its own transaction. */
async function migrate(exec: (sql: string) => Promise<unknown>, applied: () => Promise<string[]>) {
  await exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    id text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`);
  const done = new Set(await applied());
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue;
    const id = m.id.replace(/'/g, "''");
    await exec(`BEGIN;\n${m.sql}\nINSERT INTO schema_migrations (id) VALUES ('${id}');\nCOMMIT;`);
  }
}

/** Migrate through the connection drizzle already holds (PGlite or a pg Pool). */
function migrateDb(db: Db): Promise<void> {
  if (process.env.DATABASE_URL) {
    const pool = (db as unknown as { $client: Pool }).$client;
    return migrate(
      async (sql) => {
        const c = await pool.connect();
        try {
          await c.query(sql);
        } catch (e) {
          await c.query("ROLLBACK").catch(() => undefined);
          throw e;
        } finally {
          c.release();
        }
      },
      async () => (await pool.query<{ id: string }>("SELECT id FROM schema_migrations")).rows.map((r) => r.id),
    );
  }
  const client = (db as unknown as { $client: PGlite }).$client;
  return migrate(
    async (sql) => {
      try {
        await client.exec(sql);
      } catch (e) {
        await client.exec("ROLLBACK").catch(() => undefined);
        throw e;
      }
    },
    async () => (await client.query<{ id: string }>("SELECT id FROM schema_migrations")).rows.map((r) => r.id),
  );
}

async function open(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    // Real PostgreSQL server (production / VPS / Neon)
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: url, max: 10 });
    return drizzlePg(pool, { schema }) as unknown as Db;
  }
  // Embedded PostgreSQL (PGlite) for local use — no install needed.
  // It is NOT safe for two processes to open the same folder (e.g. `next build` or a second
  // `next dev` while the app runs): that damages the database. A lock file prevents it.
  const { PGlite } = await import("@electric-sql/pglite");
  const dataDir = getDataDir();
  await mkdir(/*turbopackIgnore: true*/ dataDir, { recursive: true });
  takeLock(path.join(dataDir, "pgdata.lock"));
  await restoreEmptyDirs(path.join(dataDir, "pgdata"));
  const client = new PGlite(path.join(dataDir, "pgdata"));
  // Close cleanly on Ctrl+C / stop, so everything is written to disk.
  const close = () => {
    client.close().finally(() => process.exit(0));
  };
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
  return drizzlePglite(client, { schema });
}

/**
 * PostgreSQL refuses to start without these folders, and they are normally empty — so zip,
 * cloud-sync and copy tools often drop them when the project moves to another PC.
 */
const EMPTY_DIRS = [
  "pg_commit_ts", "pg_dynshmem", "pg_notify", "pg_replslot", "pg_serial", "pg_snapshots", "pg_stat", "pg_stat_tmp",
  "pg_tblspc", "pg_twophase", "pg_logical/mappings", "pg_logical/snapshots", "pg_wal/archive_status", "pg_wal/summaries",
];
async function restoreEmptyDirs(pgdata: string) {
  if (!existsSync(/*turbopackIgnore: true*/ path.join(pgdata, "PG_VERSION"))) return; // new database: PGlite creates it all
  for (const d of EMPTY_DIRS) await mkdir(/*turbopackIgnore: true*/ path.join(pgdata, d), { recursive: true });
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** One process per database folder. A lock left by a stopped process is taken over. */
function takeLock(file: string) {
  try {
    const other = Number(readFileSync(/*turbopackIgnore: true*/ file, "utf8"));
    if (other && other !== process.pid && alive(other)) {
      throw new Error(
        `ডেটাবেস অন্য একটা প্রসেসে (PID ${other}) খোলা আছে। একসাথে দুটো খুললে ডেটাবেস নষ্ট হয় — আগে সেটা বন্ধ করুন। ` +
          `(The database is open in process ${other}; stop it first.)`,
      );
    }
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  writeFileSync(/*turbopackIgnore: true*/ file, String(process.pid));
  process.once("exit", () => {
    try {
      if (readFileSync(/*turbopackIgnore: true*/ file, "utf8") === String(process.pid)) unlinkSync(/*turbopackIgnore: true*/ file);
    } catch {}
  });
}

/** Make sure this code's migrations have run on the shared connection (once per migration list). */
async function ensureMigrated(db: Db): Promise<Db> {
  const key = migrationKey();
  if (g.__socialHubMigrated === key) return db;
  if (!g.__socialHubMigrating) {
    g.__socialHubMigrating = migrateDb(db)
      .then(() => {
        g.__socialHubMigrated = key;
      })
      .finally(() => {
        g.__socialHubMigrating = undefined;
      });
  }
  await g.__socialHubMigrating;
  return db;
}

/** The database, migrated and ready. One shared connection per server process. */
export function getDb(): Promise<Db> {
  if (!g.__socialHubDbV2) {
    const p = open();
    // If startup failed (e.g. database unreachable), try again on the next request.
    p.catch(() => {
      if (g.__socialHubDbV2 === p) g.__socialHubDbV2 = undefined;
    });
    g.__socialHubDbV2 = p;
  }
  return g.__socialHubDbV2.then(ensureMigrated);
}
