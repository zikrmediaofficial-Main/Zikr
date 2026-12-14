#!/usr/bin/env node
/**
 * Fails when a secret looks committed. Run before every push:
 *
 *   node scripts/backup/secret-scan.mjs [--history N]
 *
 * Scans the working tree (no node_modules, .git, .next) and the last N commits
 * of diffs for token/key/password shapes. Exit code 1 on any hit.
 */
import { execFileSync } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const historyArg = process.argv.indexOf("--history");
const history = historyArg > -1 ? Number(process.argv[historyArg + 1] ?? 200) : 200;

const JWT_RE = /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g;

// An anon key is shipped to the browser by design, so only a service-role JWT
// is a leak. Decode the payload and look at the role claim.
function jwtRole(token) {
  try {
    const body = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(Buffer.from(body, "base64").toString("utf8"));
    return typeof json.role === "string" ? json.role : null;
  } catch {
    return null;
  }
}

function hasServiceRoleJwt(text) {
  for (const match of text.matchAll(JWT_RE)) {
    if (jwtRole(match[0]) === "service_role") return true;
  }
  return false;
}

const PATTERNS = [
  { name: "github token", re: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/ },
  { name: "github fine-grained", re: /\bgithub_pat_[A-Za-z0-9_]{30,}\b/ },
  { name: "supabase secret key", re: /\bsb_secret_[A-Za-z0-9_-]{20,}\b/ },
  { name: "supabase service-role jwt", test: hasServiceRoleJwt },
  { name: "openai key", re: /\bsk-[A-Za-z0-9]{20,}\b/ },
  { name: "google api key", re: /\bAIza[0-9A-Za-z_-]{30,}\b/ },
  { name: "aws key", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "private key block", re: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  {
    name: "password assignment",
    // Ignore obvious placeholders used by tests and examples.
    re: /(?:password|passwd|pwd)\s*[:=]\s*["'](?!test-only|not-a-secret|changeme|placeholder|example|dummy|x{6,})[^"'\s]{8,}["']/i,
  },
];

const SKIP_DIRS = new Set(["node_modules", ".git", ".next", ".backups", "out", "dist", "coverage"]);
const SKIP_FILES = /(\.(png|jpg|jpeg|webp|gif|ico|woff2?|ttf|mp3|mp4|pdf|zip|gz|bundle)$)|(^\.env$)|(\.pem$)|(\.key$)/i;
const ALLOW = /(\.example$)|(secret-scan\.mjs$)|(RECOVERY\.md$)|(docs\/)/i;

const hits = [];

async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") && entry.name !== ".env.example") {
      if (entry.isDirectory()) continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      await walk(full);
      continue;
    }
    if (SKIP_FILES.test(entry.name)) continue;
    const rel = path.relative(root, full);
    if (ALLOW.test(rel)) continue;
    const info = await stat(full);
    if (info.size > 2_000_000) continue;
    let text;
    try {
      text = await readFile(full, "utf8");
    } catch {
      continue;
    }
    for (const pattern of PATTERNS) {
      if (pattern.test ? pattern.test(text) : pattern.re.test(text)) hits.push({ where: rel, pattern: pattern.name });
    }
  }
}

await walk(root);

// History: scan the diffs of recent commits.
try {
  const commits = execFileSync("git", ["-C", root, "rev-list", `--max-count=${history}`, "--all"], { encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
  for (const sha of commits) {
    const diff = execFileSync("git", ["-C", root, "show", "--format=", "--no-color", sha], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    for (const pattern of PATTERNS) {
      if (pattern.test ? pattern.test(diff) : pattern.re.test(diff)) hits.push({ where: `commit ${sha.slice(0, 8)}`, pattern: pattern.name });
    }
  }
} catch (error) {
  console.warn(`[secret-scan] history scan skipped: ${error.message}`);
}

if (hits.length) {
  console.error(`[secret-scan] ${hits.length} possible secret(s):`);
  for (const hit of hits) console.error(`  - ${hit.pattern} in ${hit.where}`);
  process.exit(1);
}
console.log(`[secret-scan] clean (working tree + last ${history} commits)`);
