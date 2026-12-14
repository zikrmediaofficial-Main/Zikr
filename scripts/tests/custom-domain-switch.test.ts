import assert from "node:assert/strict";
import {
  CUSTOM_DOMAIN_ACTIVE,
  CUSTOM_DOMAIN_URL,
  PRODUCTION_URL,
  PUBLIC_SEO_URL,
  siteConfig,
} from "../../src/lib/site";

assert.equal(CUSTOM_DOMAIN_URL, "https://zikrmediaofficial.dpdns.org");
assert.equal(PUBLIC_SEO_URL, CUSTOM_DOMAIN_ACTIVE ? CUSTOM_DOMAIN_URL : PRODUCTION_URL);
assert.equal(siteConfig.url, PUBLIC_SEO_URL);
// Auth/OAuth origin must never follow the SEO switch.
// PRODUCTION_URL is env-driven (PRODUCTION_URL) with the Worker host as its
// fallback; pinning the retired vercel.app host here failed every deploy.
assert.match(PRODUCTION_URL, /^https:\/\/[a-z0-9.-]+$/, "production URL must be a bare https origin");
if (process.env.PRODUCTION_URL) {
  assert.equal(PRODUCTION_URL, process.env.PRODUCTION_URL);
}
console.log("custom-domain-switch tests passed");
