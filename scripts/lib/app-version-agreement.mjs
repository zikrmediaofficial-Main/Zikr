/**
 * The comparison behind scripts/verify-app-version-agreement.mjs, kept separate so a test can
 * prove it fails on the cases it exists for instead of only passing on the day it ran.
 *
 * verdict:
 *   agree       the site advertises one release and the download serves the same one
 *   disagree    the two name different releases, or one is silent while the other is not
 *   unmeasured  neither surface named a release, so nothing was compared
 */
export function compareAppVersion({ advertisedTag, advertisedVersion, servedTag, downloadStatus }) {
  const advertised = (advertisedTag ?? "").trim();
  const served = (servedTag ?? "").trim();
  const version = (advertisedVersion ?? "").trim();

  if (!advertised && !served) {
    return {
      verdict: "unmeasured",
      message:
        "nothing is advertised and nothing is served, so no agreement was measured - this is not a pass",
    };
  }
  if (advertised && served && advertised !== served) {
    return {
      verdict: "disagree",
      message: `the site advertises ${advertised} and the download serves ${served}: the badge names a release the link does not deliver`,
    };
  }
  if (advertised && !served) {
    return {
      verdict: "disagree",
      message: `the site advertises ${advertised} but the download answered ${downloadStatus ?? "?"} with no release`,
    };
  }
  if (!advertised && served) {
    return {
      verdict: "disagree",
      message: `the download serves ${served} but nothing advertises it`,
    };
  }
  if (version && version.replace(/^v/i, "") !== advertised.replace(/^v/i, "")) {
    return { verdict: "disagree", message: `the payload names version ${version} but tag ${advertised}` };
  }
  return { verdict: "agree", message: `${served} is advertised and served` };
}
