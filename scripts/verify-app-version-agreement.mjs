#!/usr/bin/env node
/**
 * Does the version the site advertises match the artefact its download link serves?
 *
 * The footer badge used to print package.json's version while /api/download/android redirected to
 * whatever release the selector picked. On 22 December 2026 that read "App version 1.1.25" over a
 * download that served v1.1.24, and /releases/tags/v1.1.25 was a 404 - a badge naming a release that
 * did not exist.
 *
 * This asks the two surfaces separately and compares them:
 *   1. GET  <site>/api/app-version      what the badge shows
 *   2. GET  <site>/api/download/android where the download actually goes
 *   3. HEAD <release page for that tag> whether the artefact it names exists
 *
 * It fails when the two disagree, and it fails when the advertised tag does not resolve. When the
 * site says it cannot read the release, there is nothing advertised to disagree with, and this says
 * so rather than passing silently - a green step that measured nothing is the defect this whole
 * check exists to catch.
 *
 * USAGE
 *   SITE_URL=https://zikrmediaofficial.dpdns.org node scripts/verify-app-version-agreement.mjs
 */
// The canonical host sits behind the zone's bot rules: a scripted client without the CI header is
// challenged with a 403, and a 403 here would read as "the release cannot be read" rather than "the
// check was refused". Loaded first, before anything fetches.
import "./ci-fetch-header.mjs";

const SITE_URL = (process.env.SITE_URL || "https://zikrmediaofficial.dpdns.org").replace(/\/$/, "");
const GITHUB_REPO = process.env.GITHUB_REPOSITORY || "zikrmediaofficial-Main/Zikr";
// Optional, and used only for the release lookup: an unauthenticated runner shares its rate limit
// with everything else on that IP, and a 403 there would read as "the tag does not exist".
const GITHUB_TOKEN = (process.env.GITHUB_TOKEN || "").trim();
const UA = "Mozilla/5.0 (compatible; ZIKR app-version agreement check)";

import { compareAppVersion } from "./lib/app-version-agreement.mjs";

function tagFromLocation(location) {
  if (!location) return null;
  const match = location.match(/\/releases\/download\/([^/]+)\//);
  return match ? decodeURIComponent(match[1]) : null;
}

async function main() {
  const versionResponse = await fetch(`${SITE_URL}/api/app-version`, { headers: { "user-agent": UA }, redirect: "manual" });
  const payload = versionResponse.ok ? await versionResponse.json() : null;
  const advertisedTag = typeof payload?.tag === "string" ? payload.tag.trim() : "";
  const advertisedVersion = typeof payload?.version === "string" ? payload.version.trim() : "";

  const downloadResponse = await fetch(`${SITE_URL}/api/download/android`, {
    headers: { "user-agent": UA },
    redirect: "manual",
  });
  const servedTag = tagFromLocation(downloadResponse.headers.get("location"));

  console.log(
    `app-version-agreement: /api/app-version ${versionResponse.status} tag=${advertisedTag || "none"} ` +
      `version=${advertisedVersion || "none"}; /api/download/android ${downloadResponse.status} tag=${servedTag || "none"}`,
  );

  const comparison = compareAppVersion({
    advertisedTag,
    advertisedVersion,
    servedTag,
    downloadStatus: downloadResponse.status,
  });
  if (comparison.verdict === "disagree") throw new Error(comparison.message);
  if (comparison.verdict === "unmeasured") {
    console.log(`app-version-agreement: ${comparison.message}`);
    // Exit 2, never 0: a run that compared nothing must not read as a pass in a green pipeline.
    process.exitCode = 2;
    return;
  }

  const releaseResponse = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/tags/${encodeURIComponent(servedTag)}`, {
    headers: {
      "user-agent": UA,
      accept: "application/vnd.github+json",
      ...(GITHUB_TOKEN ? { authorization: `Bearer ${GITHUB_TOKEN}` } : {}),
    },
  });
  if (releaseResponse.status === 404) {
    throw new Error(`the download serves ${servedTag}, and that tag does not exist on ${GITHUB_REPO}`);
  }
  if (!releaseResponse.ok) {
    throw new Error(`could not read the release ${servedTag}: HTTP ${releaseResponse.status}`);
  }
  console.log(`app-version-agreement: ${servedTag} is advertised, served and exists`);
}

await main();
