/**
 * Generated from scripts/clay-series/manifests/*.json by scripts/generate-clay-manifest-index.mjs. Do not edit by hand.
 *
 * The manifests are the source of truth; this module exists so the placement route can tie a finished film
 * to the manifest it was built from at runtime, where a Worker cannot read the build directory.
 * scripts/tests/clay-manifest-index.test.ts compares this file to the directory and names the manifest that
 * drifted, and the generator's --check mode fails a build where they disagree.
 */
export type ClayManifestEntry = {
  manifestPath: string;
  /** The sha256 of the film this manifest builds, or null when no film sha is recorded for it. */
  filmSha256: string | null;
};

export const CLAY_MANIFEST_DIRECTORY = "scripts/clay-series/manifests";

export const CLAY_MANIFESTS: ClayManifestEntry[] = [
  {
    "manifestPath": "scripts/clay-series/manifests/adam.json",
    "filmSha256": null,
  },
  {
    "manifestPath": "scripts/clay-series/manifests/badr-manifest-v4.json",
    "filmSha256": null,
  },
  {
    "manifestPath": "scripts/clay-series/manifests/ibrahim.json",
    "filmSha256": "d3d596682ebda6f0406ed452a543deaaf1f5eba8201e249265a6d4dbe07f9c75",
  },
  {
    "manifestPath": "scripts/clay-series/manifests/ismail.json",
    "filmSha256": "a4e7ee8814354623d071ecc446984c4072aa8871bf5a0270b5c72e3a604f8a53",
  },
  {
    "manifestPath": "scripts/clay-series/manifests/lut.json",
    "filmSha256": "201cba9a9490e2afa671c47c65811047a5107249fb90ed41b34159e6bdf2a3c4",
  },
  {
    "manifestPath": "scripts/clay-series/manifests/nuh.json",
    "filmSha256": null,
  },
  {
    "manifestPath": "scripts/clay-series/manifests/saleh.json",
    "filmSha256": "9898a0209539f76b7b3aa3cd83976ebe252fa2f19928675d035d7c7908b210bf",
  },
];
