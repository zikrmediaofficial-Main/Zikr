#!/usr/bin/env node
import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const PUBLIC_SECTIONS = new Set([
  "about", "adhkar", "audio", "battles", "companions", "competitions", "contact",
  "data-deletion", "dua", "editorial-policy", "faq", "favorites", "hadith", "kids",
  "knowledge", "layl", "library", "licences", "mushaf", "occasions", "offline-library",
  "onboarding", "p", "platform", "prayer-times", "privacy", "profile", "prophets",
  "qibla", "quran", "radio", "ramadan", "reciters", "scholars", "search", "sections",
  "seerah", "settings", "spiritual-ai", "stories", "tafsir", "tasbeeh", "tawasheeh",
  "terms", "topics", "videos", "wird", "zakat",
]);
const MAX_PATHS = 20;
const SAFE_SEGMENT = /^[a-z0-9][a-z0-9_-]{0,99}$/;

export function normalizeCachePurgePaths(input, siteUrl) {
  const base = new URL(siteUrl);
  if (base.protocol !== "https:" || base.username || base.password || base.pathname !== "/" || base.search || base.hash) {
    throw new Error("SITE_URL must be a plain HTTPS origin.");
  }

  const values = String(input ?? "").split(",").map((value) => value.trim()).filter(Boolean);
  if (values.length === 0) throw new Error("At least one public path is required.");
  if (values.length > MAX_PATHS) throw new Error("At most " + MAX_PATHS + " paths may be purged in one run.");

  const result = [];
  const seen = new Set();
  for (const path of values) {
    if (!path.startsWith("/") || path.startsWith("//")) {
      throw new Error("Path must be origin-relative and start with one slash: " + path);
    }
    if (path.includes("\\") || path.includes("%") || path.includes("?") || path.includes("#") || /[\u0000-\u001f\u007f]/.test(path)) {
      throw new Error("Encoded paths, backslashes, query strings, fragments, and control characters are not allowed: " + path);
    }
    if (path !== "/" && (path.endsWith("/") || path.includes("//"))) {
      throw new Error("Duplicate or trailing path separators are not allowed: " + path);
    }

    const url = new URL(path, base.origin);
    if (url.origin !== base.origin || url.pathname !== path || url.search || url.hash) {
      throw new Error("Path does not resolve to the configured site origin: " + path);
    }

    if (path !== "/") {
      const segments = path.slice(1).split("/");
      if (segments[0] === "en" || segments[0] === "ar") segments.shift();
      if (segments.length < 1 || segments.length > 2 || !PUBLIC_SECTIONS.has(segments[0])) {
        throw new Error("Only known public section roots and one content slug are allowed: " + path);
      }
      if (!segments.every((segment) => SAFE_SEGMENT.test(segment))) {
        throw new Error("Path contains a segment outside the public slug character set: " + path);
      }
    }

    if (seen.has(path)) throw new Error("Duplicate purge path: " + path);
    seen.add(path);
    result.push(path);
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const paths = normalizeCachePurgePaths(process.env.PATHS, process.env.SITE_URL);
    const joined = paths.join(",");
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "paths=" + joined + "\n");
    console.log("Validated " + paths.length + " public cache path(s).");
  } catch (error) {
    console.error("cache-purge-paths: " + (error instanceof Error ? error.message : String(error)));
    process.exit(1);
  }
}
