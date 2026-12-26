import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { D1WaitlistStore } from './waitlist';

const here = dirname(fileURLToPath(import.meta.url));
const migrationSql = readFileSync(join(here, '../migrations/0001_waitlist.sql'), 'utf8');

function makeD1Adapter(db: DatabaseSync): D1Database {
  const adapter = {
    prepare(query: string) {
      const stmt = db.prepare(query);
      let boundValues: unknown[] = [];
      const prepared = {
        bind(...values: unknown[]) {
          boundValues = values;
          return prepared;
        },
        async run() {
          const info = stmt.run(...(boundValues as (string | number | bigint | Uint8Array | null)[]));
          return { success: true, results: [], meta: { changes: Number(info.changes) } };
        },
      };
      return prepared;
    },
  };
  return adapter as unknown as D1Database;
}

describe('D1WaitlistStore', () => {
  it('applies 0001_waitlist.sql, inserts rows, and deduplicates case-insensitively', async () => {
    const db = new DatabaseSync(':memory:');
    db.exec(migrationSql);
    const store = new D1WaitlistStore(makeD1Adapter(db));

    const first = await store.add({ email: 'Alex@Example.com', emailNormalized: 'alex@example.com', createdAt: 1000 });
    expect(first).toEqual({ created: true });

    const duplicate = await store.add({ email: 'alex@example.com', emailNormalized: 'alex@example.com', createdAt: 2000 });
    expect(duplicate).toEqual({ created: false });

    const rows = db.prepare('SELECT email_normalized, email, created_at FROM waitlist').all();
    expect(rows).toEqual([{ email_normalized: 'alex@example.com', email: 'Alex@Example.com', created_at: 1000 }]);
  });
});
