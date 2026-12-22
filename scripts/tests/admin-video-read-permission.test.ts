import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { resolve } from "node:path";
import {
  ADMIN_PERMISSIONS,
  ADMIN_ROLE_PERMISSIONS,
  type AdminRole,
} from "../../src/lib/access/admin-permissions";

const read = (path: string) => stripComments(readFileSync(resolve(process.cwd(), path), "utf8"));

// 1. Looking and acting are two permissions.
assert.ok("video.read" in ADMIN_PERMISSIONS, "video.read must exist, or the control centre cannot be opened without the power to change it");
assert.ok("video.manage" in ADMIN_PERMISSIONS, "video.manage stays for the mutations");

// 2. Nobody loses sight of a page they could already open. Every role that can manage video must
//    still be able to look at it: this change makes "can look" expressible, it does not move anyone.
const roles = Object.keys(ADMIN_ROLE_PERMISSIONS) as AdminRole[];
for (const role of roles) {
  const permissions = ADMIN_ROLE_PERMISSIONS[role];
  if (permissions.includes("video.manage")) {
    assert.ok(
      permissions.includes("video.read"),
      `role ${role} can manage video, so it must also be able to read it: a split that removes someone's page is a different change`,
    );
  }
}

// 3. Today's actual reach, pinned so a later edit is a decision rather than an accident.
assert.ok(ADMIN_ROLE_PERMISSIONS.video_manager.includes("video.read"), "the video manager keeps the page");
assert.ok(ADMIN_ROLE_PERMISSIONS.super_admin.includes("video.read"), "super_admin holds every permission");
assert.ok(ADMIN_ROLE_PERMISSIONS.admin.includes("video.read"), "admin holds every permission");
assert.equal(ADMIN_ROLE_PERMISSIONS.analyst.includes("video.read"), false,
  "the analyst does not get the video factory: granting a reader role is a separate, deliberate change");
assert.equal(ADMIN_ROLE_PERMISSIONS.analyst.includes("video.manage"), false);

// 4. The page renders on read, and only on read.
const controlCentre = read("src/app/(ar)/admin/video/control-centre/page.tsx");
assert.match(controlCentre, /requireAdminPermission\("video\.read"\)/, "the control centre must render for a reader");
assert.ok(!controlCentre.includes('requireAdminPermission("video.manage")'),
  "the control centre must not require the managing permission to render");

// 5. Pressing still costs the managing permission, and it is a stronger one than the page's.
const registry = read("src/features/admin/config/settings-registry.ts");
const automationEntry = registry.slice(registry.indexOf('key: "video_automation_enabled"'));
assert.match(automationEntry.slice(0, 400), /permission: "system\.manage"/,
  "the automation switch writes on system.manage, which is stronger than the page's read permission");
const actions = read("src/app/(ar)/admin/system-actions.ts");
assert.match(actions, /requireAdminStepUp\(definition\.permission/, "the switch write path must still pass the step-up gate");
assert.ok(!actions.includes("video.read"),
  "no write path may be gated on the read permission");

console.log("admin video read permission tests passed");
