import type { Grounds } from './ground';
import type { InteractionTypes } from './interactions';
import type { DunbarEvent } from './model';
import type { Definition } from './replaceable';

/**
 * Replaceable scoring algorithms — the Dunbar equivalent of Bluesky's custom
 * feeds. The user picks one (and its parameters); the garden walk asks it who
 * is drifting. Rings, caps and triage stay the same whichever is chosen.
 *
 * Algorithms run **on device**: the event log is end-to-end encrypted, and a
 * remote algorithm (a feed-generator-style service) would have to be handed
 * the decrypted log. See docs/decisions/0001-replaceable-scoring.md.
 */

export interface Score {
  /** 0–100, higher is healthier. Comparable within one algorithm only. */
  score: number;
  /** Whether the garden walk should surface this contact. */
  drifting: boolean;
  /** Quiet for so long that it looks settled that way. Only ever true of a drifting contact. */
  resting: boolean;
}

export interface FoldContext<Snapshot> {
  /** Evaluate every score as of this time. */
  now: number;
  /** What each kind of interaction means. Defaults to the built-in ones. */
  interactions?: InteractionTypes;
  /** What each friendship runs on. Algorithms can ignore it. */
  grounds?: Grounds;
  /** Continue from an earlier fold's snapshot instead of from an empty log. */
  from?: Snapshot;
}

export interface FoldResult<Snapshot> {
  scores: Map<string, Score>;
  /** Opaque state to pass back as `from` with only the newer events. */
  snapshot: Snapshot;
}

/** A configured, runnable algorithm. Must be pure and deterministic. */
export interface VitalityAlgorithm<Snapshot = unknown> {
  readonly id: string;
  readonly version: number;
  fold(events: readonly DunbarEvent[], ctx: FoldContext<Snapshot>): FoldResult<Snapshot>;
}

export type AlgorithmDefinition<Params = unknown, Snapshot = unknown> = Definition<VitalityAlgorithm<Snapshot>, Params>;
