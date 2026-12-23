#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { stripComments } from "./lib/source-code.mjs";

// Every file this reads is source, and every assertion is that a call, an import or a token is
// present in it. A comment naming that token is not the token, so the reads strip comments before
// anything is matched. stripComments keeps every offset and line number, so a failure still points
// at the line a person will find.
const readSource = (path) => stripComments(readFileSync(path, "utf8"));

const failures = [];
const requiredFiles = [
  "src/features/quran/services/offline-audio.ts",
  "src/features/notifications/services/quran-reminder.ts",
  "src/features/profile/components/profile-local-settings.tsx",
  "supabase/migrations/20261002171223_offline_quran_profile_daily_reminders.sql",
];

for (const file of requiredFiles) {
  if (!existsSync(file)) failures.push(`missing required file: ${file}`);
}

const readText = (path) => readSource(path);

const quranServer = readText("src/features/quran/services/quran-server.ts");
if (!quranServer.includes('getServerEnv().SUPABASE_SERVICE_ROLE_KEY')) {
  failures.push("Quran server must use the public read path directly when the optional Preview service-role key is absent");
}

const offlineAudio = readText("src/features/quran/services/offline-audio.ts");
if (offlineAudio.includes('from("storage")') || offlineAudio.includes("Supabase Storage")) {
  failures.push("offline Quran audio manager must not use Supabase Storage");
}
for (const token of [
  "caches.open",
  "downloadQuranAudio",
  "removeQuranAudio",
  "resolveQuranAudio",
]) {
  if (!offlineAudio.includes(token)) failures.push(`offline audio manager missing ${token}`);
}

const bridge = readText("src/components/layout/native-capacitor-bridge.tsx");
for (const token of ["downloadFile", "deleteFile", "getFileUrl", "convertFileSrc"]) {
  if (!bridge.includes(token)) failures.push(`native bridge missing ${token}`);
}

const profile = readText("src/features/profile/services/profile.ts");
for (const token of ["preferred_reciter_code", "daily_wird_target", "timezone", "bio"]) {
  if (!profile.includes(token)) failures.push(`profile persistence missing ${token}`);
}

const reminder = readText("src/features/reminders/services/reminder-preferences.ts");
for (const token of ["quran_enabled", "quran_time", "quran_message"]) {
  if (!reminder.includes(token)) failures.push(`Quran reminder persistence missing ${token}`);
}

const packageJson = JSON.parse(readText("package.json"));
if (!packageJson.scripts?.["quran:offline:check"]) failures.push("package.json must register quran:offline:check");
if (!packageJson.scripts?.verify?.includes("pnpm quran:offline:check")) failures.push("verify must include quran:offline:check");
if (!packageJson.scripts?.["verify:pr"]?.includes("pnpm quran:offline:check")) failures.push("verify:pr must include quran:offline:check");

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("Quran offline library verification passed.");
