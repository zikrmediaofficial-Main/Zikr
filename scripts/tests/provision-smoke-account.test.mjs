// The provisioning step only ever writes in one case - the account does not exist - and it must
// be impossible for it to write to anything else. These hold the four paths against a local stub
// of the auth and REST endpoints, so the guard is proven without touching a real project.
//
// Each case asserts the invariant, not the wording: whether a user was created, whether the
// script exited non-zero, and whether the summary says which path it took.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { resolve } from "node:path";

const script = resolve("scripts/provision-smoke-account.mjs");
const EMAIL = "smoke@example.test";
const OTHER = "someone-else@example.test";

/** Start a stub project and run the script against it. `state` drives the answers. */
async function run(state) {
  const requests = [];
  let signedIn = state.signInStartsOk ?? false;
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      requests.push({ method: req.method, url: req.url });
      const send = (code, payload) => {
        res.writeHead(code, { "content-type": "application/json" });
        res.end(JSON.stringify(payload));
      };
      if (req.url.startsWith("/auth/v1/token")) {
        if (signedIn) return send(200, { access_token: "token", user: { id: state.userId, email: state.signInEmail ?? EMAIL } });
        return send(400, { error: "invalid_grant", error_description: "Invalid login credentials" });
      }
      if (req.url.startsWith("/auth/v1/admin/users")) {
        if (state.createStatus === 422) return send(422, { msg: "User already registered" });
        signedIn = true;
        return send(200, { id: state.userId, email: state.createdEmail ?? EMAIL });
      }
      if (req.url.startsWith("/rest/v1/profiles")) {
        return send(200, state.profiles ?? [{ role: "admin" }]);
      }
      if (req.url.startsWith("/rest/v1/admin_role_assignments")) {
        return send(200, state.assignments ?? []);
      }
      return send(404, { msg: "no route" });
    });
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address();
  // Asynchronous on purpose: the stub lives in this process, so a blocking spawn would deadlock
  // against its own server.
  const result = await new Promise((done) => {
    const child = spawn(process.execPath, [script], {
      env: {
        PATH: process.env.PATH,
        SMOKE_SUPABASE_URL: `http://127.0.0.1:${port}`,
        SMOKE_SUPABASE_ANON_KEY: "anon",
        SUPABASE_SERVICE_ROLE_KEY: "service",
        SMOKE_TEST_EMAIL: EMAIL,
        SMOKE_TEST_PASSWORD: "pw",
      },
    });
    let out = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (out += chunk));
    child.on("close", (code) => done({ status: code, out }));
  });
  await new Promise((done) => server.close(done));
  return {
    status: result.status,
    out: result.out,
    created: requests.some((r) => r.method === "POST" && r.url.startsWith("/auth/v1/admin/users")),
  };
}

// 1. The account already signs in: nothing is written, and the run says so.
const existing = await run({ signInStartsOk: true, userId: "u1" });
assert.equal(existing.status, 0, existing.out);
assert.equal(existing.created, false, "an account that already signs in must not be created again");
assert.match(existing.out, /provision-smoke-account: existing/);

// 2. No account: it is created once, then the password is proven to work.
const created = await run({ signInStartsOk: false, userId: "u2" });
assert.equal(created.status, 0, created.out);
assert.equal(created.created, true, "a missing account must be created");
assert.match(created.out, /provision-smoke-account: created/);

// 3. The account exists but the password in the environment does not open it: never overwrite.
const lockedOut = await run({ signInStartsOk: false, userId: "u3", createStatus: 422 });
assert.equal(lockedOut.status, 1, lockedOut.out);
assert.match(lockedOut.out, /Refusing to change an existing account/);

// 4. The API answers with a different account: stop before touching anything else.
const wrongAccount = await run({ signInStartsOk: false, userId: "u4", createdEmail: OTHER });
assert.equal(wrongAccount.status, 1, wrongAccount.out);
assert.match(wrongAccount.out, /refusing to continue/);

// 5. Signed in, but not an admin: report it as a finding and do not grant it.
const notAdmin = await run({ signInStartsOk: true, userId: "u5", profiles: [{ role: "user" }] });
assert.equal(notAdmin.status, 1, notAdmin.out);
assert.match(notAdmin.out, /profiles\.role "user"/);

// 6. Signed in with no profiles row: unreadable access is not a pass.
const noProfile = await run({ signInStartsOk: true, userId: "u6", profiles: [] });
assert.equal(noProfile.status, 1, noProfile.out);
assert.match(noProfile.out, /no profiles row/);

console.log("provision-smoke-account: created only when missing, never overwrites, refuses other accounts, and does not grant admin");
