import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const layout = readFileSync("src/components/layout/root-document.tsx", "utf8");
const meta = readFileSync("src/lib/ads/adsense-meta.ts", "utf8");

// The root layout must not read request state: that is what kept every route dynamic.
assert.doesNotMatch(layout, /from "next\/headers"/, "root layout must not import next/headers");
assert.doesNotMatch(layout, /headers\(\)/, "root layout must not call headers()");
assert.doesNotMatch(layout, /cookies\(\)/, "root layout must not call cookies()");
assert.match(layout, /adsenseAccountMetaForDeployment\(/, "layout must use the deployment-level meta");

// Ad meta is still emitted on production, and only there.
assert.match(meta, /export function adsenseAccountMetaForDeployment/);
assert.match(meta, /vercelEnv/);
assert.match(meta, /toLowerCase\(\) !== "production"\) return undefined;/);
assert.match(meta, /"google-adsense-account": client/);

// The legacy per-request helper stays available and unchanged in intent.
assert.match(meta, /export function adsenseAccountMeta\(input: \{ host: string \| null; userAgent: string \| null; canonicalUrl: string \}\)/);

// No page gains an ad slot from this change: the layout never loads an ad script.
assert.doesNotMatch(layout, /adsbygoogle|pagead2\.googlesyndication/, "layout must not load ad scripts");

console.log("adsense-meta-deployment: ok");
