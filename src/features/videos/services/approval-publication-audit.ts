/**
 * Whether an approved film has a way to be published.
 *
 * The rule: an approved request must have either a published catalog row or a recorded reason it is not
 * published. Nothing here judges the film. It compares the two records that claim to know - the approval on
 * the request and the publication state of the catalog row - and reports where they disagree.
 *
 * Why this exists. On 20 December a fully reviewed, five-check-approved film sat unpublished for three days
 * with every screen saying it was approved. The human approval path wrote a site-publication queue row and the
 * automated path did not, so an approved film could be invisible to publication forever, and the admin page
 * hid the approval control once the row was reviewed, leaving no way back either. That is a check that measures
 * approval, not publication.
 *
 * Findings are ordered by severity, worst first, and the message says which record is wrong:
 *
 *   1. queue-says-published  - the queue row says published and the catalog row says it is not. Both sides
 *                              have a record and they contradict, and nothing errors. Worst, because either
 *                              record alone reads as healthy.
 *   2. no-catalog-row        - approved with nothing to publish. A film may exist on the request and have no
 *                              catalog row at all, so no queue row could ever have been written for it.
 *   3. never-queued          - an unpublished catalog row with no queue row, or one that never reached
 *                              published. The a69e1117 shape.
 *
 * A request that is not approved is not a finding, whatever its publication state: this audits approvals, and
 * refusing an unapproved film is a different gate doing its job.
 */

export type ApprovalPublicationRequest = {
  id: string;
  status?: string | null;
  category?: string | null;
  approvalStatus?: string | null;
};

export type ApprovalPublicationCatalogRow = {
  id: string;
  published: boolean | null;
  requestId?: string | null;
};

export type ApprovalPublicationQueueRow = {
  id: string;
  contentId: string;
  status: string | null;
  publishedAt?: string | null;
};

export type ApprovalPublicationFinding = {
  /** Worst first: 1 queue-says-published, 2 no-catalog-row, 3 never-queued. */
  severity: 1 | 2 | 3;
  kind: "queue-says-published" | "no-catalog-row" | "never-queued";
  requestId: string;
  catalogVideoId: string | null;
  queueRowId: string | null;
  message: string;
};

export type ApprovalPublicationAudit = {
  approved: number;
  published: number;
  findings: ApprovalPublicationFinding[];
  /** Published rows that carry no queue row, or a queue row that failed. Reported, never a finding: the film
   *  is on the site, which is the outcome the rule asks for. */
  notes: string[];
};

const PUBLISHED_QUEUE_STATES = new Set(["published"]);

export function auditApprovedPublication(input: {
  requests: readonly ApprovalPublicationRequest[];
  catalog: readonly ApprovalPublicationCatalogRow[];
  queue: readonly ApprovalPublicationQueueRow[];
}): ApprovalPublicationAudit {
  const catalogByRequest = new Map<string, ApprovalPublicationCatalogRow>();
  for (const row of input.catalog) {
    const requestId = (row.requestId ?? "").trim();
    if (!requestId) continue;
    // A request with two catalog rows is itself a defect, but not this one's: keep the first and let the
    // duplicate be reported by whoever owns catalog uniqueness.
    if (!catalogByRequest.has(requestId)) catalogByRequest.set(requestId, row);
  }
  const queueByContentId = new Map<string, ApprovalPublicationQueueRow>();
  for (const row of input.queue) {
    const contentId = (row.contentId ?? "").trim();
    if (!contentId) continue;
    if (!queueByContentId.has(contentId)) queueByContentId.set(contentId, row);
  }

  const findings: ApprovalPublicationFinding[] = [];
  const notes: string[] = [];
  let approved = 0;
  let published = 0;

  for (const request of input.requests) {
    if (request.approvalStatus !== "approved") continue;
    approved += 1;
    const catalogRow = catalogByRequest.get(request.id) ?? null;
    const queueRow = catalogRow ? queueByContentId.get(catalogRow.id) ?? null : null;

    if (catalogRow && catalogRow.published === true) {
      published += 1;
      if (!queueRow) notes.push(`${request.id}: published catalog row ${catalogRow.id} with no queue row`);
      else if (!PUBLISHED_QUEUE_STATES.has(queueRow.status ?? "")) {
        notes.push(`${request.id}: published catalog row ${catalogRow.id}, queue row ${queueRow.id} is ${queueRow.status}`);
      }
      continue;
    }

    if (!catalogRow) {
      findings.push({
        severity: 2,
        kind: "no-catalog-row",
        requestId: request.id,
        catalogVideoId: null,
        queueRowId: null,
        message:
          `approved request ${request.id} has no catalog row, so nothing could enqueue it: ` +
          `a film approved with nowhere to publish is not approved, it is invisible`,
      });
      continue;
    }

    if (queueRow && PUBLISHED_QUEUE_STATES.has(queueRow.status ?? "")) {
      findings.push({
        severity: 1,
        kind: "queue-says-published",
        requestId: request.id,
        catalogVideoId: catalogRow.id,
        queueRowId: queueRow.id,
        message:
          `queue row ${queueRow.id} says published${queueRow.publishedAt ? ` at ${queueRow.publishedAt}` : ""} ` +
          `and catalog row ${catalogRow.id} says published=false: both records exist and they contradict`,
      });
      continue;
    }

    findings.push({
      severity: 3,
      kind: "never-queued",
      requestId: request.id,
      catalogVideoId: catalogRow.id,
      queueRowId: queueRow?.id ?? null,
      message:
        `approved request ${request.id} has catalog row ${catalogRow.id} unpublished and ` +
        (queueRow ? `its queue row ${queueRow.id} is ${queueRow.status}` : "no queue row at all"),
    });
  }

  findings.sort((left, right) => left.severity - right.severity || left.requestId.localeCompare(right.requestId));
  return { approved, published, findings, notes };
}

/** One line per finding, worst first, so a guard's output reads in the order that matters. */
export function formatApprovalPublicationAudit(audit: ApprovalPublicationAudit): string {
  const lines: string[] = [];
  lines.push(
    `approved requests: ${audit.approved}, published: ${audit.published}, findings: ${audit.findings.length}`,
  );
  for (const finding of audit.findings) lines.push(`[${finding.severity}] ${finding.kind}: ${finding.message}`);
  for (const note of audit.notes) lines.push(`[note] ${note}`);
  return lines.join("\n");
}
