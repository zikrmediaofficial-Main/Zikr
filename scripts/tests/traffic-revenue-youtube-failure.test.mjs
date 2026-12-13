import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// A 401, a quota error and a dead fetch used to render as the same "temporarily
// unavailable" card: YouTube's snapshot kept a status enum and no reason, while GA4
// kept `failure` and printed it. The reason now travels the same way for both, and it
// carries Google's own code - never a token and never a raw response body.
const service = readFileSync("src/features/admin/services/traffic-revenue.ts", "utf8");
const metricsHelper = readFileSync("src/features/admin/services/traffic-revenue-metrics.ts", "utf8");
const panel = readFileSync("src/features/admin/components/traffic-revenue-panel.tsx", "utf8");
const credentialService = readFileSync("src/features/social/services/youtube-oauth-credentials.ts", "utf8");

assert.match(service, /failure\?: string;/, "the YouTube snapshot must carry a failure reason");
assert.match(service, /`oauth \$\{tokenResponse\.status\}/, "a rejected token must record its status and error code");
assert.match(service, /`reports \$\{summaryResponse\.status\}/, "a rejected report must record its status, code and reason");
assert.match(service, /fetch failed \(\$\{error instanceof Error \? error\.name : typeof error\}\)/, "a thrown fetch must say so instead of looking like a data problem");
assert.doesNotMatch(
  service,
  /} catch \{\n    \/\/ Token, access-token, and raw API responses are intentionally never logged or returned\.\n    return unavailable\("unavailable"\);/,
  "the outer catch must not answer without a reason",
);
assert.doesNotMatch(service, /`oauth \$\{tokenResponse\.status\}[^`]*access_token/, "the oauth failure must never carry the token");
assert.match(panel, /snapshot\.youtubeAnalytics\.failure/, "the panel must print the reason next to the YouTube label");
assert.match(panel, /رد YouTube: \{snapshot\.youtubeAnalytics\.failure\}/);

assert.match(credentialService, /"channel_mismatch"/, "a channel mismatch must not be reported as a missing scope");
assert.match(metricsHelper, /case "channel_mismatch":/, "the mismatch needs its own label and sentence");
assert.match(service, /credential\.status === "channel_mismatch"\) return unavailable\("channel_mismatch"\)/);
assert.doesNotMatch(
  credentialService,
  /if \(!matchesConfiguredYouTubeChannel[\s\S]{0,120}permission_missing/,
  "the mismatch branch must return its own status",
);

console.log("YouTube failure detail and channel mismatch are distinguishable.");
