/**
 * A person's choice of background for one film, and the record that it was theirs.
 *
 * The chooser picks a sequence from the topic, the family the type prefers and the film's own id. That is
 * right for a film nobody has looked at, and wrong the moment somebody has: a person who has seen the
 * shelf and wants THIS film on THAT plate must not be answered with a reason the chooser invented. So the
 * override is read before the chooser runs, it wins when it is valid, and the film records both what was
 * asked for and that a person asked - so "why did this film get this background" answers "someone chose it
 * on this date" rather than showing a selection reason that never ran.
 *
 * An override that names something the store does not hold is not silently ignored either: it is reported
 * in the attribution, because a choice that quietly did nothing is worse than a refusal.
 */
import type { BackgroundStore, BackgroundSequence } from "./background-store";
import { familyOfSequence } from "./background-store";

export type BackgroundOverride = {
  /** The sequence to draw, when the person picked one. */
  sequenceId?: string | null;
  /** The family to draw from, when they picked a family rather than a sequence. */
  family?: string | null;
  /** When a person recorded the choice, ISO. */
  recordedAt?: string | null;
  /** Who recorded it, as the admin records people: an id or a label. */
  recordedBy?: string | null;
};

export type OverrideResolution =
  | {
      applied: true;
      sequence: BackgroundSequence;
      family: string | null;
      record: { kind: "sequence" | "family"; requested: string; recordedAt: string; recordedBy: string | null };
    }
  | { applied: false; reason: string; requested: string };

/** Read an override off a row's content without trusting its shape. */
export function readBackgroundOverride(value: unknown): BackgroundOverride | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const text = (field: unknown): string | null =>
    typeof field === "string" && field.trim().length > 0 ? field.trim() : null;
  const override: BackgroundOverride = {
    sequenceId: text(record.sequenceId),
    family: text(record.family),
    recordedAt: text(record.recordedAt),
    recordedBy: text(record.recordedBy),
  };
  return override.sequenceId || override.family ? override : null;
}

/**
 * The sequence the override names, or why it cannot be honoured.
 *
 * A sequence is honoured only when the store holds it and every plate it names is in the store: a film
 * that drew three of four plates would be a film with a hole in it, and the renderer refuses that anyway.
 * A family is honoured by taking that family's first complete sequence for the film's topic, which is the
 * same rule the chooser uses, so the two cannot disagree about what "this family" means.
 */
export function resolveBackgroundOverride(
  store: BackgroundStore,
  override: BackgroundOverride | null,
  options: { topic?: string; recordedAt?: string } = {},
): OverrideResolution | null {
  if (!override) return null;
  const recordedAt = override.recordedAt ?? options.recordedAt ?? new Date().toISOString();
  const plateIds = new Set(store.plates.map((plate) => plate.id));
  if (override.sequenceId) {
    const sequence = store.sequences.find((candidate) => candidate.id === override.sequenceId);
    if (!sequence) {
      return { applied: false, reason: `the store holds no sequence called ${override.sequenceId}`, requested: override.sequenceId };
    }
    const missing = sequence.plateIds.filter((id) => !plateIds.has(id));
    if (missing.length) {
      return { applied: false, reason: `sequence ${sequence.id} names plates the store does not hold: ${missing.join(", ")}`, requested: sequence.id };
    }
    return {
      applied: true,
      sequence,
      family: familyOfSequence(store, sequence),
      record: { kind: "sequence", requested: sequence.id, recordedAt, recordedBy: override.recordedBy ?? null },
    };
  }
  const family = override.family!;
  const inFamily = store.sequences.filter((sequence) => familyOfSequence(store, sequence) === family);
  const complete = inFamily.find((sequence) => sequence.plateIds.every((id) => plateIds.has(id)));
  if (!complete) {
    return {
      applied: false,
      reason: inFamily.length
        ? `family ${family} has ${inFamily.length} sequences and none of them is complete`
        : `the store holds no sequence in family ${family}`,
      requested: family,
    };
  }
  return {
    applied: true,
    sequence: complete,
    family,
    record: { kind: "family", requested: family, recordedAt, recordedBy: override.recordedBy ?? null },
  };
}
