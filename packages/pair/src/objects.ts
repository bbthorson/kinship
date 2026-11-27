import type { z } from 'zod';
import { PAIR_NSID } from './nsid';
import { type Did, type ObjectRef, PairObjectSchema, PairPatchSchema, type PairRecord } from './schema';

type Json = z.core.util.JSONType;

/** Internal map key. Not a URI, and never stored. */
export const objectKey = (ref: ObjectRef): string => `${ref.author} ${ref.rkey}`;

interface Stamp {
  seq: number;
  rkey: string;
  author: Did;
}

/** Total order on writes: Lamport seq, then rkey (a TID), then author. */
export function compareStamp(a: Stamp, b: Stamp): number {
  if (a.seq !== b.seq) return a.seq - b.seq;
  if (a.rkey !== b.rkey) return a.rkey < b.rkey ? -1 : 1;
  return a.author === b.author ? 0 : a.author < b.author ? -1 : 1;
}

export interface SharedObject {
  ref: ObjectRef;
  kind: string;
  createdAt: string;
  fields: Record<string, Json>;
  archived: boolean;
  /** Highest seq applied. A new patch from this device should use `seq + 1`. */
  seq: number;
  /** Who made the latest change applied. */
  lastEditor: Did;
}

export interface FoldResult {
  objects: Map<string, SharedObject>;
  /** Patches whose root hasn't been fetched yet, by object key. Kept, not dropped. */
  orphans: Map<string, number>;
  /** Records that failed validation or don't belong to this pair. */
  ignored: number;
}

/** A field value or a deletion, with the write that set it. */
type Register = { value: Json | undefined; stamp: Stamp };

/**
 * Fold one pair's object and patch records into current state (decision 0004).
 * Every field, and `archived`, is its own last-writer-wins register, so the
 * result is the same whatever order records arrive in.
 */
export function foldSharedObjects(pairId: string, members: readonly [Did, Did], records: readonly PairRecord[]): FoldResult {
  const isMember = (d: string) => d === members[0] || d === members[1];
  const roots = new Map<string, { ref: ObjectRef; kind: string; createdAt: string; fields: Record<string, Json> }>();
  const patches: { key: string; stamp: Stamp; set: Record<string, Json>; unset: string[]; archived?: boolean }[] = [];
  let ignored = 0;

  for (const r of records) {
    if (!isMember(r.author)) { ignored++; continue; }
    if (r.collection === PAIR_NSID.object) {
      const o = PairObjectSchema.safeParse(r.value);
      if (!o.success || o.data.pairId !== pairId) { ignored++; continue; }
      const ref = { author: r.author, rkey: r.rkey };
      roots.set(objectKey(ref), { ref, kind: o.data.kind, createdAt: o.data.createdAt, fields: o.data.fields });
    } else if (r.collection === PAIR_NSID.patch) {
      const p = PairPatchSchema.safeParse(r.value);
      if (!p.success || p.data.pairId !== pairId || !isMember(p.data.target.author)) { ignored++; continue; }
      patches.push({
        key: objectKey(p.data.target),
        stamp: { seq: p.data.seq, rkey: r.rkey, author: r.author },
        set: p.data.set ?? {},
        unset: p.data.unset ?? [],
        ...(p.data.archived !== undefined && { archived: p.data.archived }),
      });
    }
  }

  const objects = new Map<string, SharedObject>();
  const fieldRegs = new Map<string, Map<string, Register>>();
  const archivedRegs = new Map<string, { value: boolean; stamp: Stamp }>();
  const lastWrite = new Map<string, Stamp>();
  const orphans = new Map<string, number>();

  for (const [key, root] of roots) {
    // The root's own fields are writes at seq 0, so any patch beats them.
    const stamp: Stamp = { seq: 0, rkey: root.ref.rkey, author: root.ref.author };
    fieldRegs.set(key, new Map(Object.entries(root.fields).map(([f, value]) => [f, { value, stamp }])));
    objects.set(key, { ...root, fields: {}, archived: false, seq: 0, lastEditor: root.ref.author });
  }

  const latest = (cur: { stamp: Stamp } | undefined, stamp: Stamp) => !cur || compareStamp(stamp, cur.stamp) > 0;

  for (const p of patches) {
    const obj = objects.get(p.key);
    const regs = fieldRegs.get(p.key);
    if (!obj || !regs) { orphans.set(p.key, (orphans.get(p.key) ?? 0) + 1); continue; }
    for (const [f, value] of Object.entries(p.set)) if (latest(regs.get(f), p.stamp)) regs.set(f, { value, stamp: p.stamp });
    for (const f of p.unset) if (latest(regs.get(f), p.stamp)) regs.set(f, { value: undefined, stamp: p.stamp });
    if (p.archived !== undefined && latest(archivedRegs.get(p.key), p.stamp)) archivedRegs.set(p.key, { value: p.archived, stamp: p.stamp });
    const prev = lastWrite.get(p.key);
    if (!prev || compareStamp(p.stamp, prev) > 0) lastWrite.set(p.key, p.stamp);
  }

  for (const [key, obj] of objects) {
    for (const [f, reg] of fieldRegs.get(key) ?? []) if (reg.value !== undefined) obj.fields[f] = reg.value;
    obj.archived = archivedRegs.get(key)?.value ?? false;
    const last = lastWrite.get(key);
    if (last) { obj.seq = last.seq; obj.lastEditor = last.author; }
  }

  return { objects, orphans, ignored };
}
