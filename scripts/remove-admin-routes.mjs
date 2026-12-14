#!/usr/bin/env node
/**
 * Removes the zikr-admin Worker routes from the zone.
 *
 * Used as the failure path of the deploy: if the admin Worker does not answer
 * /admin after its routes are attached, the routes come off again so the
 * request falls back to the public Worker, which still carries admin code until
 * the public build is pruned later in the same job.
 */
const token = process.env.CLOUDFLARE_API_TOKEN;
const zone = process.env.CLOUDFLARE_ZONE_ID ?? "0911e4e9448d31f2be1a206becf266c6";

if (!token) {
  console.error("CLOUDFLARE_API_TOKEN is not set");
  process.exit(1);
}

const base = `https://api.cloudflare.com/client/v4/zones/${zone}/workers/routes`;
const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

const list = await fetch(base, { headers });
const listed = await list.json();
if (!listed.success) {
  console.error("could not list routes", listed.errors);
  process.exit(1);
}

const targets = (listed.result ?? []).filter((route) =>
  /\/admin\*$/.test(route.pattern) && route.script === "zikr-admin",
);

for (const route of targets) {
  const response = await fetch(`${base}/${route.id}`, { method: "DELETE", headers });
  const body = await response.json();
  console.log(`route ${route.pattern}: ${body.success ? "removed" : "failed"}`);
  if (!body.success) process.exit(1);
}

if (targets.length === 0) console.log("no zikr-admin routes to remove");
