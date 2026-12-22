#!/usr/bin/env node
/**
 * A Facebook credential failure must disable Facebook only.
 *
 * The step reads both credential rows before it decides anything, and the property the isolation
 * guards exist for is behavioural: a Facebook lookup that fails, or answers with nothing, must not
 * abort the step before the independent YouTube readiness check has run and been reported.
 *
 * This runs the step's own shell with psql stubbed, in three Facebook modes - the query fails, it
 * returns an empty array, it returns a row - with a healthy YouTube row in all three, and then the
 * other way round: a YouTube lookup that fails must not take Facebook with it either.
 *
 * A guard that greps the workflow's source for `if ! facebook_json="$(psql` proves the text is
 * there. It would not notice if the guarded read stopped guarding. This notices.
 */
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const workflow = readFileSync(".github/workflows/publish-social.yml", "utf8");
const NAME = "      - name: Validate production credentials and isolate enabled providers\n";
const start = workflow.indexOf(NAME);
assert.ok(start >= 0, "the workflow must carry the credential validation step under this name");
const rest = workflow.slice(start + NAME.length);
const next = rest.search(/\n {6}- name: /);
const block = next > 0 ? rest.slice(0, next) : rest;
const runAt = block.indexOf("        run: |\n");
assert.ok(runAt >= 0, "the credential validation step must be a shell script");
const script = block
  .slice(runAt + "        run: |\n".length)
  .split("\n")
  .map((line) => line.replace(/^ {10}/, ""))
  .join("\n");

const root = mkdtempSync(join(tmpdir(), "publish-social-credentials-"));
const bin = join(root, "bin");
mkdirSync(bin);
mkdirSync(join(root, "scripts", "jobs"), { recursive: true });
// The step asks Google whether the stored YouTube token still works. That question is not this
// test's subject, and the answer only decides YOUTUBE_CREDENTIAL_READY, so the script is a stub.
writeFileSync(join(root, "scripts", "jobs", "youtube-readiness.mjs"), "process.exit(0);\n");

writeFileSync(
  join(bin, "psql"),
  `#!/usr/bin/env bash
sql=""
while [ $# -gt 0 ]; do
  case "$1" in
    -c) sql="$2"; shift 2 ;;
    *) shift ;;
  esac
done
case "$sql" in
  *social_platform_credentials*)
    case "\${FAKE_FACEBOOK:-row}" in
      fail) echo "psql: error: could not connect to server" >&2; exit 2 ;;
      empty) printf '[]\\n'; exit 0 ;;
      *) printf '%s\\n' "$FAKE_FACEBOOK_ROW"; exit 0 ;;
    esac
    ;;
  *youtube_oauth_credentials*)
    case "\${FAKE_YOUTUBE:-row}" in
      fail) echo "psql: error: could not connect to server" >&2; exit 2 ;;
      empty) printf '[]\\n'; exit 0 ;;
      *) printf '%s\\n' "$FAKE_YOUTUBE_ROW"; exit 0 ;;
    esac
    ;;
  *) echo "psql: unexpected query" >&2; exit 3 ;;
esac
`,
);
chmodSync(join(bin, "psql"), 0o755);

const FACEBOOK_ROW = JSON.stringify([
  {
    is_enabled: true,
    connection_status: "connected",
    page_id: "1234567890",
    expires_at: null,
    granted_permissions: ["pages_show_list", "pages_read_engagement", "pages_manage_posts"],
  },
]);
const YOUTUBE_ROW = JSON.stringify([
  {
    channel_id: "UC0000000000000000000000",
    granted_scopes: [
      "https://www.googleapis.com/auth/youtube.upload",
      "https://www.googleapis.com/auth/youtube.readonly",
      "https://www.googleapis.com/auth/yt-analytics.readonly",
      "https://www.googleapis.com/auth/youtube.force-ssl",
    ],
  },
]);

function run(env) {
  const githubEnv = join(root, `env-${Math.random().toString(16).slice(2)}`);
  writeFileSync(githubEnv, "");
  const result = spawnSync("bash", ["-c", script], {
    cwd: root,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      GITHUB_ENV: githubEnv,
      GITHUB_STEP_SUMMARY: join(root, "summary.md"),
      SUPABASE_DB_URL: "postgres://stub/stub",
      CLOUDINARY_CLOUD_NAME: "cloud",
      CLOUDINARY_API_KEY: "key",
      CLOUDINARY_API_SECRET: "secret",
      FACEBOOK_PUBLISHING_REQUESTED: "true",
      YOUTUBE_PUBLISHING_REQUESTED: "true",
      YOUTUBE_CLIENT_ID: "client-id",
      YOUTUBE_CLIENT_SECRET: "client-secret",
      FAKE_FACEBOOK_ROW: FACEBOOK_ROW,
      FAKE_YOUTUBE_ROW: YOUTUBE_ROW,
      ...env,
    },
  });
  const written = Object.fromEntries(
    readFileSync(githubEnv, "utf8")
      .split("\n")
      .filter((line) => line.includes("="))
      .map((line) => {
        const at = line.indexOf("=");
        return [line.slice(0, at), line.slice(at + 1)];
      }),
  );
  return { ...result, written };
}

try {
  // 1. The Facebook query fails outright.
  const facebookFailed = run({ FAKE_FACEBOOK: "fail" });
  assert.equal(
    facebookFailed.status,
    0,
    `a Facebook credential read failure must not abort the step:\n${facebookFailed.stdout}${facebookFailed.stderr}`,
  );
  assert.equal(facebookFailed.written.SOCIAL_PUBLISH_FACEBOOK_ENABLED, "false", "Facebook must fail closed");
  assert.equal(
    facebookFailed.written.SOCIAL_PUBLISH_YOUTUBE_ENABLED,
    "true",
    "the YouTube readiness check must still run and report after a Facebook failure",
  );
  assert.equal(
    facebookFailed.written.YOUTUBE_CREDENTIAL_READY,
    "true",
    "the YouTube credential path must still be evaluated after a Facebook failure",
  );
  assert.match(
    `${facebookFailed.stdout}${facebookFailed.stderr}`,
    /disabling only Facebook publishing/,
    "the warning must name Facebook as the only provider disabled",
  );

  // 2. The Facebook query answers with nothing.
  const facebookEmpty = run({ FAKE_FACEBOOK: "empty" });
  assert.equal(facebookEmpty.status, 0, "an empty Facebook lookup must not abort the step");
  assert.equal(facebookEmpty.written.SOCIAL_PUBLISH_FACEBOOK_ENABLED, "false", "Facebook must fail closed");
  assert.equal(
    facebookEmpty.written.SOCIAL_PUBLISH_YOUTUBE_ENABLED,
    "true",
    "an empty Facebook lookup must not disable YouTube",
  );

  // 3. Both reads succeed.
  const bothReady = run({});
  assert.equal(bothReady.status, 0, `both reads succeeding must pass:\n${bothReady.stdout}${bothReady.stderr}`);
  assert.equal(bothReady.written.SOCIAL_PUBLISH_FACEBOOK_ENABLED, "true", "a healthy Facebook row must enable Facebook");
  assert.equal(bothReady.written.SOCIAL_PUBLISH_YOUTUBE_ENABLED, "true", "a healthy YouTube row must enable YouTube");

  // 4. The other direction: a failed YouTube read must not take Facebook with it.
  const youtubeFailed = run({ FAKE_YOUTUBE: "fail" });
  assert.equal(youtubeFailed.status, 0, "a YouTube credential read failure must not abort the step");
  assert.equal(youtubeFailed.written.SOCIAL_PUBLISH_YOUTUBE_ENABLED, "false", "YouTube must fail closed");
  assert.equal(
    youtubeFailed.written.SOCIAL_PUBLISH_FACEBOOK_ENABLED,
    "true",
    "a YouTube failure must not disable Facebook",
  );
} finally {
  rmSync(root, { recursive: true, force: true });
}

console.log(
  "publish-social-credential-isolation: ok (Facebook fails/empty/row never aborts the YouTube check, and a YouTube failure never disables Facebook)",
);
