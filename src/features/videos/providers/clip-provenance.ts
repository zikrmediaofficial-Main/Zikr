/**
 * Who signs off on a clip library asset at registration.
 *
 * Owner rule, 2026-12-02 (his words to the assistant): "اعتماد فوري لاي اصل بصري
 * يضاف جديد ونشره تلقائي، مش عايز اشوف حاجه موقوفه ابدا" - instant approval for
 * any new visual asset, published automatically, nothing left sitting stopped.
 *
 * The boundary that keeps his channels safe: only footage this project produced
 * or owns outright approves itself. Stock and third-party footage stays pending
 * for human review, because auto-approving someone else's material is what gets
 * a channel struck. The media and rights checks are unchanged either way; this
 * only decides who signs.
 */
export const CLIP_AUTO_APPROVAL_RULE =
  "owner-rule-2026-12-02: instant approval for visual assets the project produces or owns";

const OWN_PROVENANCE_SOURCE_KINDS = new Set(["flow_manual", "owned_original"]);

export function isOwnProvenanceClip(sourceKind: string | null | undefined): boolean {
  return OWN_PROVENANCE_SOURCE_KINDS.has(String(sourceKind ?? "").trim());
}

/** The status a newly registered clip starts in, and the reviewer note that explains it. */
export function clipRegistrationDecision(sourceKind: string | null | undefined, uploaderLabel: string): {
  status: "approved" | "pending";
  rightsReviewer: string;
  autoApproved: boolean;
} {
  if (!isOwnProvenanceClip(sourceKind)) {
    return { status: "pending", rightsReviewer: uploaderLabel, autoApproved: false };
  }
  return {
    status: "approved",
    rightsReviewer: "System auto-approval (own provenance) - " + CLIP_AUTO_APPROVAL_RULE,
    autoApproved: true,
  };
}
