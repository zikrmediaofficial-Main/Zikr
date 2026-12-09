#!/usr/bin/env node
/**
 * Verify the Admin Release manager tag and the unique GitHub draft that match
 * the current package version, without ever creating or modifying a tag or a
 * release.
 *
 * This is the GitHub Actions twin of the CircleCI `android-release-draft` job,
 * so the release gate can keep the same check on either CI source. The Admin
 * Release service stays the sole owner of tag and draft creation; this script
 * only reads and verifies.
 */
import { readFileSync } from "node:fs";

const repository = process.env.RELEASE_REPOSITORY?.trim() || "zikrmediaofficial-Main/Zikr";
const sourceSha =
  process.env.RELEASE_COMMIT_SHA?.trim() ||
  process.env.GITHUB_SHA?.trim() ||
  process.env.CIRCLE_SHA1?.trim() ||
  "";
const branch =
  process.env.RELEASE_BRANCH?.trim() ||
  process.env.GITHUB_REF_NAME?.trim() ||
  process.env.CIRCLE_BRANCH?.trim() ||
  "";
const token = (process.env.GH_TOKEN || process.env.GITHUB_TOKEN || "").trim();

const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const releaseTag = readFileSync(".release-tag", "utf8").trim();
const notes = readFileSync("docs/releases/" + version + ".md", "utf8");

if (branch !== "main") {
  throw new Error("The Android release draft check runs on main only, received branch: " + (branch || "unset") + ".");
}
if (!/^[0-9a-f]{40}$/.test(sourceSha)) {
  throw new Error("RELEASE_COMMIT_SHA/GITHUB_SHA is not a full commit SHA.");
}
if (releaseTag !== "v" + version) {
  throw new Error("package.json and .release-tag do not match.");
}
if (!notes.includes("Release tag: `" + releaseTag + "`")) {
  throw new Error("Release notes do not declare the canonical tag.");
}

const api = async (path, method = "GET", body) => {
  const response = await fetch("https://api.github.com/repos/" + repository + path, {
    method,
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const raw = await response.text();
  let data = {};
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    throw new Error("Non-JSON response from GitHub for " + path);
  }
  if (!response.ok && response.status !== 404) {
    throw new Error(
      "GitHub API " + method + " " + path + " failed (" + response.status + "): " + (data.message || raw.slice(0, 500)),
    );
  }
  return { status: response.status, data };
};

const currentMain = await api("/commits/main");
if (currentMain.data.sha !== sourceSha) {
  console.log("main advanced beyond this source commit; newer main pipeline must verify the release.");
  process.exit(0);
}

const commitMessage = String(currentMain.data.commit?.message || "").split("\n")[0];
const isReleasePreparationCommit = commitMessage.startsWith("release: prepare Android ");
const maxAttempts = isReleasePreparationCommit ? 24 : 1;

// The Admin Release service is the sole owner of tag and draft creation.
// This job only verifies the immutable tag and the unique matching release.
for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
  const releaseList = await api("/releases?per_page=100&page=1");
  if (releaseList.status !== 200 || !Array.isArray(releaseList.data)) {
    throw new Error("Could not inspect GitHub releases before Android release verification.");
  }
  const matchingReleases = releaseList.data.filter((item) => item?.tag_name === releaseTag);
  if (matchingReleases.length > 1) {
    const releaseIds = matchingReleases.map((item) => String(item.id || "unknown")).join(", ");
    const message = "Multiple GitHub releases exist for " + releaseTag + " (IDs: " + releaseIds + ").";
    if (isReleasePreparationCommit) {
      throw new Error(message + " Refusing to prepare or publish artifacts against an ambiguous release.");
    }
    // Existing duplicate draft records must not make ordinary main CI red.
    // Keep the release gate green for unrelated source changes, while the
    // explicit release-preparation and publisher paths remain fail-closed.
    console.log("::warning::" + message + " Android release preparation is blocked until an owner resolves the duplicate drafts.");
    process.exit(0);
  }

  if (matchingReleases.length === 1) {
    const existingRelease = matchingReleases[0];
    const existingTagRef = await api("/git/ref/tags/" + encodeURIComponent(releaseTag));
    if (existingTagRef.status === 404) {
      if (isReleasePreparationCommit && attempt < maxAttempts) {
        console.log("Waiting for the Admin Release service to finish creating the immutable tag (attempt " + attempt + "/" + maxAttempts + ").");
        await new Promise((resolve) => setTimeout(resolve, 5000));
        continue;
      }
      throw new Error("An existing GitHub release has no matching Git tag.");
    }

    let existingTargetSha = existingTagRef.data.object?.sha;
    let existingTargetType = existingTagRef.data.object?.type;
    if (existingTargetType === "tag") {
      const existingTagObject = await api("/git/tags/" + existingTargetSha);
      existingTargetSha = existingTagObject.data.object?.sha;
      existingTargetType = existingTagObject.data.object?.type;
    }
    if (existingTargetType !== "commit" || !/^[0-9a-f]{40}$/.test(existingTargetSha || "")) {
      throw new Error("Existing release tag does not resolve to a commit; refusing to alter it.");
    }
    if (isReleasePreparationCommit && existingTargetSha !== sourceSha) {
      throw new Error("The Admin Release tag does not point to the exact release-preparation commit; refusing to publish mismatched Android artifacts.");
    }

    console.log(
      "Verified the single " +
        (existingRelease.draft ? "draft" : "published") +
        " release " +
        releaseTag +
        " against immutable tag commit " +
        existingTargetSha +
        ". This job did not create or modify a release.",
    );
    process.exit(0);
  }

  if (!isReleasePreparationCommit) {
    console.log("No Android release-preparation commit is being verified. The Admin Release service owns tag and draft creation; this job will not create a release.");
    process.exit(0);
  }

  // GitHub hides draft Releases from unauthenticated REST requests. When this
  // job runs without a token, an empty public release list is not proof that
  // the Admin-created draft is missing, so the immutable signed tag is verified
  // here instead. The authenticated GitHub publisher still verifies uniqueness,
  // draft state, and release identity before it consumes any asset.
  const privateDraftTagRef = await api("/git/ref/tags/" + encodeURIComponent(releaseTag));
  if (privateDraftTagRef.status === 404) {
    if (attempt < maxAttempts) {
      console.log("Waiting for the Admin Release service to create the immutable tag " + releaseTag + " (attempt " + attempt + "/" + maxAttempts + ").");
      await new Promise((resolve) => setTimeout(resolve, 5000));
      continue;
    }
    throw new Error("The Admin Release service did not create the immutable tag " + releaseTag + " within the 2-minute verification window.");
  }

  let privateDraftTagTargetSha = privateDraftTagRef.data.object?.sha;
  let privateDraftTagTargetType = privateDraftTagRef.data.object?.type;
  if (privateDraftTagTargetType === "tag") {
    const privateDraftTagObject = await api("/git/tags/" + privateDraftTagTargetSha);
    if (
      privateDraftTagObject.status !== 200 ||
      privateDraftTagObject.data.verification?.verified !== true ||
      privateDraftTagObject.data.verification?.reason !== "valid"
    ) {
      throw new Error("The private-draft fallback requires a GitHub-verified GPG signature for " + releaseTag + ".");
    }
    privateDraftTagTargetSha = privateDraftTagObject.data.object?.sha;
    privateDraftTagTargetType = privateDraftTagObject.data.object?.type;
  }

  if (privateDraftTagTargetType !== "commit" || privateDraftTagTargetSha !== sourceSha) {
    throw new Error("The immutable Android tag does not resolve to the exact release-preparation commit; refusing to continue.");
  }

  console.log(
    "Verified the GitHub-verified signed tag " +
      releaseTag +
      " -> " +
      privateDraftTagTargetSha +
      ". The draft is private and not enumerable without a GitHub token; the authenticated Android publisher must verify exactly one matching draft and draft state before any artifact is accepted.",
  );
  process.exit(0);
}

throw new Error("The Admin Release service did not create exactly one verified draft for " + releaseTag + " within the 2-minute verification window.");
