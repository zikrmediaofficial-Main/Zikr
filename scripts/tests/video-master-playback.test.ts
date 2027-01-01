import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { masterAnswers, resolveMasterUrl } from "../../src/features/videos/services/master-playback";

type Call = { url: string; method: string; range?: string };
const calls: Call[] = [];

function stub(responses: Array<Response | Error>) {
  calls.length = 0;
  let index = 0;
  (globalThis as { fetch: unknown }).fetch = async (url: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers as HeadersInit);
    calls.push({ url, method: (init.method ?? "GET").toUpperCase(), range: headers.get("range") ?? undefined });
    const next = responses[Math.min(index, responses.length - 1)];
    index += 1;
    if (next instanceof Error) throw next;
    return next;
  };
}

const mp4 = (length = "1048576", type = "video/mp4") =>
  new Response(null, { status: 200, headers: { "content-type": type, "content-length": length } });

// 1. A master that answers with a real video plays.
stub([mp4()]);
assert.equal(await masterAnswers("https://res.cloudinary.com/x/video/upload/m.mp4"), true);
assert.equal(calls[0].method, "HEAD", "the cheap probe is a HEAD first");

// 2. A missing master does not play - the embed keeps the page.
stub([new Response(null, { status: 404 })]);
assert.equal(await masterAnswers("https://example.test/gone.mp4"), false);

// 3. An unreachable host does not play, and does not throw into the render.
stub([new Error("ETIMEDOUT")]);
assert.equal(await masterAnswers("https://example.test/timeout.mp4"), false);

// 4. A page that is not a video does not play.
stub([mp4("1048576", "text/html")]);
assert.equal(await masterAnswers("https://example.test/page.html"), false);

// 5. A zero-length body is not a master.
stub([mp4("0")]);
assert.equal(await masterAnswers("https://example.test/empty.mp4"), false);

// 6. A host that refuses HEAD is settled by one ranged byte.
stub([
  new Response(null, { status: 405 }),
  new Response(null, { status: 206, headers: { "content-type": "video/mp4", "content-range": "bytes 0-0/1048576" } }),
]);
assert.equal(await masterAnswers("https://example.test/no-head.mp4"), true);
assert.equal(calls[1].method, "GET");
assert.equal(calls[1].range, "bytes=0-0");

// 7. The detail page cannot play our master without the probe, and the platform comes first.
const page = readFileSync(new URL("../../src/app/(ar)/videos/[slug]/page.tsx", import.meta.url), "utf8");
// The rule, not a spelling: whatever expression decides the player, it must await the probe before it
// chooses our master, and the platform embed must be what the page renders by default.
const playerBlock = page.slice(page.indexOf("const masterUrl"), page.indexOf("const publicCaption"));
assert.ok(playerBlock.includes("await masterAnswers("), "playing our master must be gated on the probe");
assert.ok(
  page.indexOf("masterAnswers") < page.indexOf("src={platform.embedUrl}"),
  "the probe must be resolved before the player is chosen",
);
assert.ok(
  page.includes('const showsMaster = masterPlayable && (overridesToMaster || !platform);'),
  "our master plays only when no platform carries the film, or when a person overrode it",
);

// 8. A hosted film is probed at an absolute URL, and a path that cannot be resolved is not a master.
assert.equal(
  resolveMasterUrl("/videos/film.mp4", "https://example.test"),
  "https://example.test/videos/film.mp4",
  "a site-relative master resolves against the site before it is probed",
);
assert.equal(
  resolveMasterUrl("/videos/film.mp4"),
  "https://zikrmediaofficial.dpdns.org/videos/film.mp4",
  "with no site given, the canonical site is used",
);
assert.equal(resolveMasterUrl("not a url"), null, "an unresolvable master is not a master");
assert.equal(resolveMasterUrl("http://example.test/film.mp4"), null, "a plain-http master is not a master");
// The page names the decision now: the master is playable only when it resolves to a URL and that URL
// answers. Same property as before - an unresolvable master falls back to the embed - read from the
// value the page actually computes.
assert.ok(
  page.includes("const masterPlayable = masterUrl !== null && (await masterAnswers(masterUrl));"),
  "an unresolvable master must fall back to the embed",
);

console.log("Master resolution passed: a hosted path is probed absolutely, an unresolvable one falls back.");

console.log("Master-playback guard passed: a dead master falls back to the embed, never to a broken player.");
