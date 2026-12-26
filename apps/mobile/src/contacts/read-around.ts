export interface Range {
  offset: number;
  limit: number;
}

// Android limits how many contacts one query can name.
const CHUNK = 400;

/**
 * Reads rows for everyone, skipping only the contacts that can't be read.
 * expo-contacts fails a whole request over one badly formatted date, so when
 * that happens this narrows down to the contacts responsible.
 */
export async function readAround(total: number, read: (range?: Range) => Promise<unknown[]>): Promise<{ rows: unknown[]; skipped: number }> {
  try {
    return { rows: await read(), skipped: 0 };
  } catch {
    const rows: unknown[] = [];
    let skipped = 0;
    const visit = async (range: Range): Promise<void> => {
      try {
        rows.push(...(await read(range)));
      } catch {
        if (range.limit === 1) {
          skipped++;
          return;
        }
        const half = Math.ceil(range.limit / 2);
        await visit({ offset: range.offset, limit: half });
        await visit({ offset: range.offset + half, limit: range.limit - half });
      }
    };
    for (let offset = 0; offset < total; offset += CHUNK) await visit({ offset, limit: Math.min(CHUNK, total - offset) });
    return { rows, skipped };
  }
}
