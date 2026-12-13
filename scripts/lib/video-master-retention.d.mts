export type RebuildRecord = {
  sourceId?: unknown;
  category?: unknown;
  voice?: unknown;
  template?: unknown;
  palette?: unknown;
  durationSeconds?: unknown;
  text?: unknown;
  timingSource?: unknown;
};

export type MasterRetentionDecision = {
  action: "purge" | "skip";
  reason:
    | "purged"
    | "not-confirmed-on-youtube"
    | "no-master"
    | "unknown-age"
    | "younger-than-retention"
    | "record-incomplete"
    | "licence-window";
  missing: string[];
  ageDays: number | null;
  /** Set on a licence purge: whether the record could rebuild the film. */
  rebuildable?: boolean;
};

export type MasterRetentionSummary = {
  purge: number;
  licencePurge: number;
  unrebuildable: number;
  skipped: Record<string, number>;
  incompleteFields: Record<string, number>;
};

export declare const DEFAULT_MASTER_RETENTION_DAYS: number;
export declare const RECITATION_LICENCE_DAYS: number;
export declare const REBUILD_REQUIRED_FIELDS: readonly string[];
export declare function missingRebuildFields(record: RebuildRecord | null | undefined): string[];
export declare function decideMasterRetention(input: {
  record: RebuildRecord | null | undefined;
  youtubeId?: unknown;
  hasMaster: boolean;
  createdAt?: string | null;
  now: Date;
  retentionDays: number;
  /** True when the film's audio is Quran Foundation recitation. */
  licenceBound?: boolean;
}): MasterRetentionDecision;
export declare function summarizeMasterRetention(
  decisions: readonly MasterRetentionDecision[],
): MasterRetentionSummary;
