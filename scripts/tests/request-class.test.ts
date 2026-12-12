import assert from "node:assert/strict";
import { classifyRequest } from "../../src/lib/request-class";

const h = (map: Record<string, string>) => ({ get: (k: string) => map[k.toLowerCase()] ?? null });

assert.equal(classifyRequest({ pathname: "/", headers: h({}) }), "page");
assert.equal(classifyRequest({ pathname: "/quran/2/10", headers: h({}) }), "page");
assert.equal(classifyRequest({ pathname: "/api/health", headers: h({}) }), "api");
assert.equal(classifyRequest({ pathname: "/_next/static/chunks/4220.js", headers: h({}) }), "asset");
assert.equal(classifyRequest({ pathname: "/icons/app-192.png", headers: h({}) }), "asset");
assert.equal(classifyRequest({ pathname: "/sw-prayer-times-cache.js", headers: h({}) }), "asset");

// A prefetch is a page request the reader never made.
assert.equal(classifyRequest({ pathname: "/quran", search: "?_rsc=abc", headers: h({ rsc: "1", "next-router-prefetch": "1" }) }), "rsc-prefetch");
assert.equal(classifyRequest({ pathname: "/quran", headers: h({ rsc: "1", "next-router-prefetch": "1" }) }), "rsc-prefetch");
assert.equal(classifyRequest({ pathname: "/quran", headers: h({ rsc: "1", purpose: "prefetch" }) }), "rsc-prefetch");

// A client-side navigation also carries rsc=1, and it is a real page view.
assert.equal(classifyRequest({ pathname: "/quran", headers: h({ rsc: "1" }) }), "page");

console.log("request-class: page, api, asset and prefetch are told apart, and a client-side navigation stays a page");
