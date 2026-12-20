import assert from "node:assert/strict";
import test from "node:test";
import {
  auditApprovedPublication,
  formatApprovalPublicationAudit,
  type ApprovalPublicationCatalogRow,
  type ApprovalPublicationQueueRow,
  type ApprovalPublicationRequest,
} from "../../src/features/videos/services/approval-publication-audit";

/**
 * The rule under test: an approved request must have either a published catalog row or a recorded reason it is
 * not published. The fixtures are the three shapes found in production on 2026-12-20, each named after the row
 * it came from, so the next reader can recognise them.
 */

function approved(id: string): ApprovalPublicationRequest {
  return { id, status: "completed", category: "quran", approvalStatus: "approved" };
}

function catalog(id: string, requestId: string, published: boolean): ApprovalPublicationCatalogRow {
  return { id, requestId, published };
}

function queue(id: string, contentId: string, status: string, publishedAt: string | null = null): ApprovalPublicationQueueRow {
  return { id, contentId, status, publishedAt };
}

test("a published catalog row passes, with or without a queue row", () => {
  const audit = auditApprovedPublication({
    requests: [approved("r-1"), approved("r-2")],
    catalog: [catalog("v-1", "r-1", true), catalog("v-2", "r-2", true)],
    queue: [queue("q-1", "v-1", "published", "2026-12-20T10:31:35Z")],
  });
  assert.equal(audit.approved, 2);
  assert.equal(audit.published, 2);
  assert.deepEqual(audit.findings, []);
  // The published row with no queue row is a note, not a finding: the film is on the site.
  assert.equal(audit.notes.length, 1);
  assert.match(audit.notes[0], /r-2/);
});

test("a queue row that says published over an unpublished catalog row is the worst finding", () => {
  // 522814f9 / c313ea01: the queue published on 12 December and the catalog row says it did not.
  const audit = auditApprovedPublication({
    requests: [approved("70abc01e")],
    catalog: [catalog("522814f9", "70abc01e", false)],
    queue: [queue("c313ea01", "522814f9", "published", "2026-12-12T22:34:07Z")],
  });
  assert.equal(audit.findings.length, 1);
  const finding = audit.findings[0];
  assert.equal(finding.kind, "queue-says-published");
  assert.equal(finding.severity, 1);
  assert.match(finding.message, /c313ea01/);
  assert.match(finding.message, /522814f9/);
  assert.match(finding.message, /contradict/);
});

test("approved with no catalog row at all is a finding, whatever the queue says", () => {
  // The eight of 2026-12-20: approved, a film on the request, no catalog row to publish.
  const audit = auditApprovedPublication({
    requests: [approved("e0ff6a38")],
    catalog: [],
    queue: [queue("q-unrelated", "v-other", "published")],
  });
  assert.equal(audit.findings.length, 1);
  assert.equal(audit.findings[0].kind, "no-catalog-row");
  assert.equal(audit.findings[0].severity, 2);
});

test("an unpublished catalog row with no queue row is the a69e1117 shape", () => {
  const audit = auditApprovedPublication({
    requests: [approved("3e4bc391")],
    catalog: [catalog("a69e1117", "3e4bc391", false)],
    queue: [],
  });
  assert.equal(audit.findings.length, 1);
  assert.equal(audit.findings[0].kind, "never-queued");
  assert.equal(audit.findings[0].severity, 3);
  assert.match(audit.findings[0].message, /no queue row at all/);
});

test("an unapproved request is never a finding, whatever its publication state", () => {
  const audit = auditApprovedPublication({
    requests: [
      { id: "r-pending", approvalStatus: "awaiting_human_review" },
      { id: "r-failed", approvalStatus: "qa_failed" },
      { id: "r-none" },
    ],
    catalog: [],
    queue: [],
  });
  assert.equal(audit.approved, 0);
  assert.deepEqual(audit.findings, []);
});

test("findings report worst first, and the message names both records", () => {
  const audit = auditApprovedPublication({
    requests: [approved("r-late"), approved("r-contradiction"), approved("r-nothing")],
    catalog: [catalog("v-late", "r-late", false), catalog("v-contradiction", "r-contradiction", false)],
    queue: [queue("q-contradiction", "v-contradiction", "published", "2026-12-12T22:34:07Z")],
  });
  assert.deepEqual(audit.findings.map((finding) => finding.severity), [1, 2, 3]);
  const rendered = formatApprovalPublicationAudit(audit);
  assert.match(rendered, /^approved requests: 3, published: 0, findings: 3/);
  assert.ok(rendered.indexOf("queue-says-published") < rendered.indexOf("no-catalog-row"));
  assert.ok(rendered.indexOf("no-catalog-row") < rendered.indexOf("never-queued"));
});

test("a published row whose queue row failed is reported as a note, not a finding", () => {
  const audit = auditApprovedPublication({
    requests: [approved("r-1")],
    catalog: [catalog("v-1", "r-1", true)],
    queue: [queue("q-1", "v-1", "failed")],
  });
  assert.deepEqual(audit.findings, []);
  assert.equal(audit.notes.length, 1);
  assert.match(audit.notes[0], /is failed/);
});
