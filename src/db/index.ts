import fs from "fs";
import path from "path";
import { Pool } from "pg";
import { PGlite } from "@electric-sql/pglite";

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbExecutor {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
}

export interface DatabaseClient extends DbExecutor {
  transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
  isExternalPostgres(): boolean;
  close(): Promise<void>;
}

const g = globalThis as unknown as {
  __autoorderDb?: DatabaseClient;
  __autoorderDbPromise?: Promise<DatabaseClient>;
  __autoorderMigrated?: boolean;
};

async function createDatabaseClient(): Promise<DatabaseClient> {
  const databaseUrl = (process.env.DATABASE_URL || "").trim();

  if (databaseUrl) {
    const pool = new Pool({
      connectionString: databaseUrl,
      max: 20,
      idleTimeoutMillis: 30000,
    });

    await pool.query("SELECT 1");

    return {
      async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
        const res = await pool.query(sql, params);
        return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
      },
      async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const txExec: DbExecutor = {
            async query<R = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<R>> {
              const res = await client.query(sql, params);
              return { rows: res.rows as R[], rowCount: res.rowCount ?? res.rows.length };
            },
          };
          const result = await fn(txExec);
          await client.query("COMMIT");
          return result;
        } catch (err) {
          await client.query("ROLLBACK");
          throw err;
        } finally {
          client.release();
        }
      },
      async exec(sql: string): Promise<void> {
        await pool.query(sql);
      },
      isExternalPostgres: () => true,
      async close(): Promise<void> {
        await pool.end();
      },
    };
  }

  // Embedded local PostgreSQL via PGlite for zero-config local execution
  const dataDir = path.resolve(process.cwd(), "data", "pgdata");
  fs.mkdirSync(dataDir, { recursive: true });
  const pgLite = new PGlite(dataDir);
  await pgLite.waitReady;

  return {
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
      const res = await pgLite.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    },
    async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
      return pgLite.transaction(async (tx) => {
        const txExec: DbExecutor = {
          async query<R = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<R>> {
            const res = await tx.query<R>(sql, params);
            return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
          },
        };
        return fn(txExec);
      });
    },
    async exec(sql: string): Promise<void> {
      await pgLite.exec(sql);
    },
    isExternalPostgres: () => false,
    async close(): Promise<void> {
      await pgLite.close();
    },
  };
}

export async function getDb(): Promise<DatabaseClient> {
  if (g.__autoorderDb) {
    if (!g.__autoorderMigrated) {
      const { ensureSchemaAndSeed } = await import("./migrate");
      await ensureSchemaAndSeed(g.__autoorderDb);
    }
    return g.__autoorderDb;
  }

  if (!g.__autoorderDbPromise) {
    g.__autoorderDbPromise = (async () => {
      const client = await createDatabaseClient();
      g.__autoorderDb = client;
      const { ensureSchemaAndSeed } = await import("./migrate");
      await ensureSchemaAndSeed(client);
      return client;
    })();
  }

  return g.__autoorderDbPromise;
}
