/**
 * The fixture rows the drift test runs through both definitions.
 *
 * One list, evaluated twice: by statesItsRecitation here, and by
 * public.video_request_states_its_recitation in PostgreSQL. Printed as CSV so the shell test can
 * load it and let SQL answer the same questions.
 *
 * Every case is a shape that has occurred or that a writer can produce today. The point of the list
 * is the bare `hasRecitation: true` in the middle: a three-way OR over the three keys accepts it,
 * and it is the row that says it has recitation and does not say whose.
 */
import { statesItsRecitation } from "../../src/features/videos/services/recitation-approval";

export const RECITATION_GUARD_CASES: Array<{ id: string; content: Record<string, unknown>; why: string }> = [
  { id: "named-source", content: { recitationSourceId: "aqib-azeez-cc0" }, why: "a named source is an answer" },
  { id: "chapters-only", content: { recitationChapters: [1, 2] }, why: "chapters are an answer" },
  { id: "no-recitation", content: { hasRecitation: false }, why: "an explicit false is complete: nothing to clear" },
  { id: "bare-true", content: { hasRecitation: true }, why: "says it has recitation and does not say whose" },
  { id: "true-and-blank-source", content: { hasRecitation: true, recitationSourceId: "   " }, why: "a blank source is not a name" },
  { id: "true-and-empty-chapters", content: { hasRecitation: true, recitationChapters: [] }, why: "an empty list names nothing" },
  { id: "numeric-source", content: { recitationSourceId: 42 }, why: "a number is not a name" },
  { id: "string-false", content: { hasRecitation: "false" }, why: "the string 'false' is not the boolean false" },
  { id: "zero-for-false", content: { hasRecitation: 0 }, why: "0 is not the boolean false" },
  { id: "silent", content: { audioUrl: "https://cdn.example/x.mp3" }, why: "declares nothing at all" },
  { id: "source-and-false", content: { recitationSourceId: "aqib-azeez-cc0", hasRecitation: false }, why: "the source wins over a stray false" },
  { id: "null-content", content: {}, why: "an empty object declares nothing" },
  // The condition another lane built its own trigger for, kept here as a named case so the record
  // shows it was considered rather than absorbed: a request that cites scripture and declares no
  // recitation is refused by the silence branch, because statesItsRecitation reads only the three
  // typed keys and a verse reference is not one of them.
  { id: "verse-citing-no-declaration", content: { surah: 8, ayahFrom: 7, ayahTo: 11, text: "..." }, why: "cites scripture and declares no recitation" },
];

if (process.argv.includes("--csv")) {
  const escape = (value: string) => '"' + value.replace(/"/g, '""') + '"';
  console.log("id,content,ts_states,why");
  for (const row of RECITATION_GUARD_CASES) {
    const verdict = statesItsRecitation(row.content);
    console.log([escape(row.id), escape(JSON.stringify(row.content)), verdict.states ? "true" : "false", escape(row.why)].join(","));
  }
}
