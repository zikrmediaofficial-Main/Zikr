import assert from "node:assert/strict";

// A queued placement's caption could not be corrected at all before this: the manual-episode route
// only creates rows, so the only repair was to place the film again, which risks a second row for
// the same film. These cases hold the line the module draws - TEXT IS EDITABLE, FACTS ARE NOT - in
// both directions: an edit on a queued row lands and reads back, an edit on a published row is
// refused, and a request that tries to move the video or the schedule is refused by name rather
// than having the fact silently dropped while the text beside it saves.

const { editQueuedPlacementText, QueueTextEditError, readPlacementDescriptions } = await import(
  "../../src/features/social/services/queue-text-edit"
);

type Row = {
  id: string;
  title: string | null;
  status: string;
  video_url: string | null;
  target_platforms: string[] | null;
  metadata: Record<string, unknown> | null;
  updated_at: string | null;
};

const baseRow = (over: Partial<Row> = {}): Row => ({
  id: "c66ccb15-ced0-48d8-a671-62c1a06ccab1",
  title: "أنبياء الله — الحلقة ٣: آدم عليه السلام",
  status: "queued",
  video_url: "https://res.cloudinary.com/dcuveyab9/video/upload/v1/prophets-clay/adam-ep1.mp4",
  target_platforms: ["youtube", "facebook"],
  metadata: {
    manualEpisodeApproval: {
      approver: "Admin sweep",
      fileSha256: "0".repeat(64),
      description: { youtube: "الوصف القديم", facebook: "الوصف القديم" },
    },
  },
  updated_at: "2026-12-18T16:45:16.064+00:00",
  ...over,
});

/** An in-memory queue row behind the same paths the service calls, including the CAS filter. */
function makeRequest(initial: Row) {
  let row: Row = structuredClone(initial);
  const writes: Array<Record<string, unknown>> = [];
  const request = async <T,>(path: string, init?: RequestInit): Promise<T | null> => {
    const method = init?.method ?? "GET";
    if (method === "GET") {
      return [structuredClone(row)] as unknown as T;
    }
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    const params = new URLSearchParams(path.split("?")[1] ?? "");
    const matches =
      params.get("id") === `eq.${row.id}` &&
      params.get("status") === `eq.${row.status}` &&
      params.get("updated_at") === `eq.${row.updated_at}` &&
      (params.get("video_url") === null ||
        params.get("video_url") === (row.video_url === null ? "is.null" : `eq.${row.video_url}`));
    if (!matches) return [] as unknown as T;
    writes.push(body);
    row = {
      ...row,
      title: typeof body.title === "string" ? body.title : row.title,
      metadata: (body.metadata as Record<string, unknown> | undefined) ?? row.metadata,
      updated_at: typeof body.updated_at === "string" ? body.updated_at : row.updated_at,
    };
    return [structuredClone(row)] as unknown as T;
  };
  return { request, writes, row: () => row };
}

// 1. An edit on a queued row lands, reads back, and advances the row version.
{
  const harness = makeRequest(baseRow());
  const result = await editQueuedPlacementText(
    {
      id: "c66ccb15-ced0-48d8-a671-62c1a06ccab1",
      description: "الوصف الجديد\n\nسطر ثانٍ.",
      now: new Date("2026-12-18T19:30:00.000Z"),
    },
    harness.request,
  );
  assert.deepEqual(result.changed, ["description"], "the description is what changed");
  assert.equal(harness.writes.length, 1, "one write, not two");
  const stored = readPlacementDescriptions(harness.row().metadata);
  assert.equal(stored?.youtube, "الوصف الجديد\n\nسطر ثانٍ.", "the youtube description reads back as written");
  assert.equal(stored?.facebook, "الوصف الجديد\n\nسطر ثانٍ.", "the facebook description reads back as written");
  assert.ok(
    Date.parse(harness.row().updated_at ?? "") > Date.parse("2026-12-18T16:45:16.064+00:00"),
    "the row version moved forward, so a second editor's stale write cannot match",
  );
  assert.equal(
    harness.row().video_url,
    baseRow().video_url,
    "the video the approver signed is untouched by a text edit",
  );
}

// 2. An edit on a published row is refused: the queue must not disagree with the channel.
{
  const harness = makeRequest(baseRow({ status: "published" }));
  await assert.rejects(
    () => editQueuedPlacementText({ id: baseRow().id, description: "أي نص" }, harness.request),
    (error: unknown) =>
      error instanceof QueueTextEditError && (error as { reason?: string }).reason === "row_not_queued",
    "a published row cannot have its text rewritten after the fact",
  );
  assert.equal(harness.writes.length, 0, "the refusal wrote nothing");
}

// 3. A fact cannot ride in on the same request, and the text beside it does not save either.
{
  const harness = makeRequest(baseRow());
  for (const [field, value] of [
    ["video_url", "https://res.cloudinary.com/dcuveyab9/video/upload/v1/prothets-clay/other.mp4"],
    ["scheduled_at", "2027-01-10T18:00:00+00:00"],
    ["target_platforms", ["youtube"]],
  ] as const) {
    await assert.rejects(
      () =>
        editQueuedPlacementText(
          { id: baseRow().id, description: "نص جديد", ...{ [field]: value } } as never,
          harness.request,
        ),
      (error: unknown) =>
        error instanceof QueueTextEditError && (error as { reason?: string }).reason === "fact_not_editable",
      `${field} is refused by name rather than dropped`,
    );
  }
  assert.equal(harness.writes.length, 0, "no partial save of the text beside a refused fact");
  assert.equal(harness.row().title, baseRow().title, "the control: the row is exactly as it was");
  assert.equal(readPlacementDescriptions(harness.row().metadata)?.youtube, "الوصف القديم");
}

// 4. A body that carries nothing to change is not a write.
{
  const harness = makeRequest(baseRow());
  const result = await editQueuedPlacementText(
    { id: baseRow().id, description: "الوصف القديم" },
    harness.request,
  );
  assert.deepEqual(result.changed, [], "the text already said this");
  assert.equal(harness.writes.length, 0, "a no-op edit does not advance the row version");
}

console.log("queue text edit contract passed.");
