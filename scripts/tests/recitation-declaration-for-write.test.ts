import assert from "node:assert/strict";
import { recitationDeclarationForWrite } from "../../src/features/videos/services/recitation-approval";

// The creation-time trigger refuses a row that cannot state its recitation, and every in-repo writer
// funnels through createVideoGenerationRequest, which now asks this function what to write. The one
// thing it must never do is write hasRecitation: false over a request that declares audio: that
// would pass the publish gate on a film nobody cleared.

// A row that already states its recitation is left exactly as it is.
const declared = recitationDeclarationForWrite({ recitationSourceId: "aqib-azeez-cc0", recitationChapters: [1] });
assert.deepEqual(declared, { content: { recitationSourceId: "aqib-azeez-cc0", recitationChapters: [1] } });

// A request that declares no audio writes an explicit false, which is true rather than convenient.
const textOnly = recitationDeclarationForWrite({ text: "..." });
assert.ok("content" in textOnly);
assert.equal((textOnly as { content: Record<string, unknown> }).content.hasRecitation, false);

// A request that declares audio and no source is REFUSED at the writer, with a reason naming what
// to do - not inserted and left for the publish gate to find.
for (const content of [
  { audioUrl: "https://cdn.example/x.mp3" },
  { humanAudioUrl: "https://cdn.example/y.mp3" },
  { recitationAudioUrls: ["https://cdn.example/z.mp3"] },
]) {
  const verdict = recitationDeclarationForWrite(content);
  assert.ok("refused" in verdict, `audio without a source must be refused: ${JSON.stringify(content)}`);
  assert.match((verdict as { refused: string }).refused, /name the approved source/);
}

// The half-declared row is refused rather than completed: the writer does not guess a source.
const bare = recitationDeclarationForWrite({ hasRecitation: true, audioUrl: "https://cdn.example/x.mp3" });
assert.ok("refused" in bare, "hasRecitation: true with audio and no source must not be completed into a declaration");

// A blank audio URL is not audio.
const blank = recitationDeclarationForWrite({ audioUrl: "   " });
assert.ok("content" in blank);
assert.equal((blank as { content: Record<string, unknown> }).content.hasRecitation, false);
