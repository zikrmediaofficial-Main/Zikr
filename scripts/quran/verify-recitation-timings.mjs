#!/usr/bin/env node
// verify-recitation-timings.mjs - make the sample a guarantee.
//
//   node scripts/quran/verify-recitation-timings.mjs                 # every recitation, every surah
//   node scripts/quran/verify-recitation-timings.mjs --surahs 1,2,112
//   node scripts/quran/verify-recitation-timings.mjs --codes alafasy,abdulbasit --probe-duration
//
// WHAT THIS IS FOR
// The player serves verse sync from ayah-level timings fetched from mp3quran's v4 API
// (src/features/quran/services/recitation-timings.ts). Today a recitation is trusted
// because it appears in MP3QURAN_RECITATION_ID. That is a list, not a measurement: a
// recitation whose timing set is short an ayah, overlaps itself, or was cut against a
// different edition of the audio still shows up as "has timings" and still syncs wrong.
//
// This walks every recitation against every surah and holds the timings to the text.
// A recitation that fails anywhere is not allowlisted: hasAyahTimings() should read the
// artifact this writes, so a failure removes verse sync instead of shipping wrong sync.
//
// WHAT IT CANNOT CATCH
// It cannot hear the audio. Timings cut against a different recording of the same surah
// pass every check here except the duration probe (--probe-duration), which compares the
// last ayah's end against the real length of the file we serve. That is why the probe
// exists and why its absence is reported rather than hidden.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tokenise } from '../../src/features/quran/utils/quran-tokenise.mjs';
import { appendStepSummary } from '../lib/guard-step-summary.mjs';

const safeCommand = (value) => String(value)
  .replace(/%/g, '%25')
  .replace(/\r/g, '%0D')
  .replace(/\n/g, '%0A');
const safeSummary = (value) => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/[\r\n]+/g, ' ');
const reportFailure = (message) => {
  console.error(`::error::${safeCommand(message)}`);
  appendStepSummary(`\n### Recitation timing verifier failed\n\n- ${safeSummary(message)}\n`);
};

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const args = process.argv.slice(2);
const get = (n, d = null) => { const i = args.indexOf('--' + n); return i === -1 ? d : args[i + 1]; };
const has = (n) => args.includes('--' + n);

const CONCURRENCY = Number(get('concurrency', 2));
const TIMEOUT_MS = Number(get('timeout-ms', 20000));
const RETRIES = Number(get('retries', 2));
const OUT = get('out', here('./recitation-timings-verdict.json'));
const ALLOWLIST_OUT = get('allowlist-out', null);
const PROBE = has('probe-duration');
// mp3quran throttles hard: a 10-recitation sweep of all 114 surahs at concurrency 3 had nine
// of the ten throttled. The job paces itself instead of retrying into a 429.
const RATE = Number(get('rate', 2)); // requests per second, across all workers
let nextSlot = 0;
async function pace() {
  const interval = 1000 / Math.max(RATE, 0.1);
  const now = Date.now();
  const wait = Math.max(0, nextSlot - now);
  nextSlot = Math.max(now, nextSlot) + interval;
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}
const STRICT = has('strict');

// The recitation map, read from source rather than duplicated here.
const timingsSource = readFileSync(here('../../src/features/quran/services/recitation-timings.ts'), 'utf8');
const mapBody = /MP3QURAN_RECITATION_ID[^{]*\{([\s\S]*?)\n\};/.exec(timingsSource);
if (!mapBody) {
  reportFailure('Could not parse MP3QURAN_RECITATION_ID from src/features/quran/services/recitation-timings.ts. Check the export name and map shape, then rerun.');
  process.exit(2);
}
const RECITATION_ID = Object.fromEntries(
  [...mapBody[1].matchAll(/"([^"]+)":\s*(\d+)/g)].map((m) => [m[1], Number(m[2])])
);

// The text we hold the timings to: the same mushaf pages the tokenise corpus test uses.
const pagesDir = here('../../public/mushaf/pages/');
const text = new Map(); // "s:a" -> word count
const ayahCount = new Map(); // surah -> ayahs
for (const file of readdirSync(pagesDir)) {
  if (!file.endsWith('.json')) continue;
  const page = JSON.parse(readFileSync(join(pagesDir, file), 'utf8'));
  for (const ayah of page.ayahs ?? []) {
    const key = `${ayah.s}:${ayah.a}`;
    if (text.has(key)) continue;
    text.set(key, tokenise(ayah.t ?? '').length);
    ayahCount.set(ayah.s, (ayahCount.get(ayah.s) ?? 0) + 1);
  }
}

// Audio files, for the duration probe. quran_audio rows are the files the player streams.
const audio = JSON.parse(readFileSync(here('../../public/offline-content/v1/quran_audio.json'), 'utf8'));
const reciters = JSON.parse(readFileSync(here('../../public/offline-content/v1/quran_reciters.json'), 'utf8'));
const audioByReciter = new Map(); // reciter uuid -> Map(surah -> url)
for (const row of audio) {
  if (!row?.reciter_id || !row?.surah_id || !row?.audio_url) continue;
  if (!audioByReciter.has(row.reciter_id)) audioByReciter.set(row.reciter_id, new Map());
  audioByReciter.get(row.reciter_id).set(Number(row.surah_id), row.audio_url);
}
// reciter code -> uuid, matched on the English name because the code and the uuid live in
// different tables. A code that does not resolve simply skips the duration probe.
const mushafReciters = JSON.parse(readFileSync(here('../../public/mushaf/reciters.json'), 'utf8'));
const uuidByCode = new Map();
for (const m of mushafReciters) {
  if (!m.template) continue;
  const prefix = m.template.replace(/\/$/, '');
  for (const [uuid, bySurah] of audioByReciter) {
    const first = bySurah.values().next().value ?? '';
    if (first.startsWith(prefix + '/')) { uuidByCode.set(m.code, uuid); break; }
  }
}

const codes = (get('codes') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const wanted = codes.length ? codes : Object.keys(RECITATION_ID);
const surahList = (get('surahs') ?? '')
  .split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n >= 1 && n <= 114);
const surahs = surahList.length ? surahList : Array.from({ length: 114 }, (_, i) => i + 1);
const surahCap = Number(get('max-surahs', 0)) || surahs.length;

const TOLERANCE_MS = 1500; // last ayah may end slightly before the file does; not after it
const INTRO_MS = 12000;    // a recitation may open with silence, a ta'awwudh or a slow basmala

async function fetchJson(url) {
  for (let attempt = 0; attempt <= RETRIES; attempt += 1) {
    await pace();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
      if (res.status === 429) {
        await new Promise((r) => setTimeout(r, 2500 * (attempt + 1)));
        if (attempt === RETRIES) { const e = new Error('HTTP 429 (throttled)'); e.throttled = true; throw e; }
        continue;
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (err) {
      if (attempt === RETRIES) throw err;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    } finally {
      clearTimeout(timer);
    }
  }
}

function checkSurah(surah, payload) {
  const problems = [];
  let rows = payload?.data?.ayahs;
  if (!Array.isArray(rows) || rows.length === 0) return { problems: ['no ayahs in the response'], rows: 0 };
  const expected = ayahCount.get(surah) ?? 0;

  // Many sets open with the basmala as ayah 0. It is a real segment, not an error, but it is
  // not one of the surah's ayahs, so it is named and removed rather than tolerated.
  const basmala = Array.isArray(rows[0]) && Number(rows[0][0]) === 0;
  if (basmala) {
    const [, bStart, bEnd] = rows[0].map(Number);
    if (!(bStart < bEnd)) problems.push('the basmala segment ends before it starts');
    rows = rows.slice(1);
  }

  // A reciter who pauses mid-ayah produces two segments with the SAME ayah number. That is
  // legitimate: the highlight stays on the right verse for both. What is not legitimate is a
  // set that renumbers after a split, so the numbers run past the surah's last ayah — which is
  // what the failing sets do, and what makes the player show the wrong verse.
  const order = [];
  for (const row of rows) {
    const ayah = Number(row?.[0]);
    if (!Number.isFinite(ayah)) { problems.push('a row has no ayah number'); continue; }
    if (order[order.length - 1] !== ayah) order.push(ayah);
  }
  const distinct = order.filter((a, i) => order.indexOf(a) === i);
  const outOfRange = distinct.filter((a) => a < 1 || a > expected);
  if (outOfRange.length) {
    problems.push(`ayah numbers run outside 1..${expected} (${outOfRange.slice(0, 4).join(', ')}${outOfRange.length > 4 ? ', …' : ''}) - the set renumbers after a split`);
  }
  if (distinct.length !== expected) {
    problems.push(`distinct ayahs ${distinct.length}, text has ${expected}`);
  }
  const repeated = distinct.filter((a) => order.indexOf(a) !== order.lastIndexOf(a));
  if (repeated.length && !outOfRange.length && distinct.length === expected) {
    // Reported, not failed: a split within an ayah is a pause, not a mis-sync.
    problems.note = `ayah${repeated.length > 1 ? 's' : ''} split into segments: ${repeated.slice(0, 6).join(', ')}`;
  }

  let prevEnd = -1;
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!Array.isArray(row) || row.length < 3) { problems.push(`row ${i + 1} is not [ayah, start, end]`); continue; }
    const [ayah, start, end] = row.map(Number);
    if (!Number.isFinite(start) || !Number.isFinite(end)) { problems.push(`ayah ${ayah} has a non-numeric time`); continue; }
    if (end <= start) problems.push(`ayah ${ayah} ends (${end}) before it starts (${start})`);
    if (start < prevEnd) problems.push(`ayah ${ayah} starts (${start}) before the previous segment ends (${prevEnd})`);
    if (i === 0 && !basmala && start > INTRO_MS) problems.push(`ayah 1 starts at ${start}ms, more than ${INTRO_MS}ms of lead-in`);
    if (text.get(`${surah}:${ayah}`) === undefined) problems.push(`ayah ${ayah} is not in the mushaf text`);
    prevEnd = end;
  }
  const last = rows[rows.length - 1];
  return { problems, rows: rows.length, basmala, splits: repeated.length, lastEndMs: Array.isArray(last) ? Number(last[2]) : null };
}

async function probeDuration(url) {
  // ffprobe reads only what it needs for an MP3 header; a truncated or wrong file throws.
  const { execFile } = await import('node:child_process');
  return await new Promise((resolve) => {
    execFile('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', url],
      { timeout: 45000 }, (err, stdout) => {
        const value = Number(String(stdout).trim());
        resolve(err || !Number.isFinite(value) ? null : value);
      });
  });
}

async function runCode(code) {
  const id = RECITATION_ID[code];
  if (!Number.isInteger(id)) return { code, ok: false, reason: 'not in MP3QURAN_RECITATION_ID', failures: [], surahsChecked: 0, ayahsChecked: 0 };
  const result = { code, id, ok: true, surahsChecked: 0, ayahsChecked: 0, failures: [], durationProbe: null };
  const queue = surahs.slice(0, surahCap);
  let index = 0;
  async function worker() {
    while (index < queue.length) {
      const surah = queue[index];
      index += 1;
      const url = `https://api.mp3quran.net/v4/recitations/${id}/surahs/${surah}/ayah-timings`;
      try {
        const payload = await fetchJson(url);
        const { problems, rows, lastEndMs } = checkSurah(surah, payload);
        result.surahsChecked += 1;
        result.ayahsChecked += rows;
        for (const p of problems) result.failures.push(`${surah}: ${p}`);
        if (PROBE && surah === (surahList[0] ?? 1)) {
          const uuid = uuidByCode.get(code);
          const audioUrl = uuid ? audioByReciter.get(uuid)?.get(surah) : null;
          if (!audioUrl) {
            result.durationProbe = { surah, status: 'no-audio-row' };
          } else {
            const seconds = await probeDuration(audioUrl);
            if (seconds === null) {
              result.durationProbe = { surah, status: 'unreadable', url: audioUrl };
            } else {
              const deltaMs = Math.round(seconds * 1000) - lastEndMs;
              result.durationProbe = { surah, status: Math.abs(deltaMs) <= TOLERANCE_MS ? 'match' : 'mismatch', deltaMs, url: audioUrl };
              if (Math.abs(deltaMs) > TOLERANCE_MS) result.failures.push(`${surah}: last ayah ends ${deltaMs}ms from the audio length (${seconds}s)`);
            }
          }
        }
      } catch (err) {
        result.surahsChecked += 1;
        if (err && err.throttled) result.throttled = (result.throttled ?? 0) + 1;
        else result.failures.push(`${surah}: fetch failed - ${err.message}`);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
  if (result.throttled) {
    result.ok = false;
    result.verified = false;
    result.reason = result.throttled + ' surahs throttled, verdict incomplete';
  } else {
    result.verified = true;
    result.ok = result.failures.length === 0;
    if (!result.ok) result.reason = result.failures.length + ' failures';
  }
  return result;
}

const started = Date.now();
const results = [];
for (let i = 0; i < wanted.length; i += CONCURRENCY) {
  const batch = wanted.slice(i, i + CONCURRENCY);
  results.push(...await Promise.all(batch.map(runCode)));
  process.stderr.write(`  ${Math.min(i + CONCURRENCY, wanted.length)}/${wanted.length} recitations\r`);
}

const allowlist = results.filter((r) => r.ok && r.verified).map((r) => r.code).sort();
const rejected = results.filter((r) => r.verified && !r.ok);
const unverified = results.filter((r) => !r.verified);
const artifact = {
  schema: 'zikr-recitation-timings-verdict/1',
  generatedAt: new Date().toISOString(),
  source: 'https://api.mp3quran.net/v4/recitations/<id>/surahs/<surah>/ayah-timings',
  surahsRequested: surahs.slice(0, surahCap),
  recitationsChecked: results.length,
  unverifiedCount: unverified.length,
  ayahsChecked: results.reduce((n, r) => n + r.ayahsChecked, 0),
  durationProbe: PROBE,
  allowlist,
  unverified: unverified.map((r) => ({ code: r.code, reason: r.reason })),
  rejected: rejected.map((r) => ({ code: r.code, id: r.id, reason: r.reason, failures: r.failures.slice(0, 12) })),
  recitations: results.map((r) => ({ code: r.code, id: r.id, ok: r.ok, surahsChecked: r.surahsChecked, ayahsChecked: r.ayahsChecked, durationProbe: r.durationProbe })),
};
writeFileSync(OUT, JSON.stringify(artifact, null, 2) + '\n');

// The app reads this one, not the full verdict: the allowlist and the numbers that justify it.
if (ALLOWLIST_OUT) {
  // A partial or throttled sweep must never overwrite the allowlist: it would either widen it
  // (surahs never checked) or narrow it (recitations marked unverified). Refuse instead.
  if (artifact.unverifiedCount > 0) {
    reportFailure(`Refusing to write the allowlist: ${artifact.unverifiedCount} of ${artifact.recitationsChecked} recitations were throttled and not judged, so the verdict is incomplete. Rerun after the source API is available; see the verdict artifact for the recitations and reasons.`);
    process.exit(3);
  }
  const compact = {
    complete: artifact.surahsRequested.length === 114,
    schema: 'zikr-recitation-timings-allowlist/1',
    generatedAt: artifact.generatedAt,
    source: artifact.source,
    verifier: 'scripts/quran/verify-recitation-timings.mjs',
    surahsChecked: artifact.surahsRequested,
    surahsCheckedCount: artifact.surahsRequested.length,
    recitationsChecked: artifact.recitationsChecked,
    ayahsChecked: artifact.ayahsChecked,
    rejectedCount: artifact.rejected.length,
    unverifiedCount: artifact.unverifiedCount,
    note: 'Only these recitations have ayah timings that line up with the mushaf. hasAyahTimings() reads this file; a recitation absent here serves no verse sync rather than the wrong verse.',
    allowlist: artifact.allowlist,
  };
  writeFileSync(ALLOWLIST_OUT, JSON.stringify(compact, null, 2) + '\n');
  console.log('allowlist written to ' + ALLOWLIST_OUT);
}

const secs = ((Date.now() - started) / 1000).toFixed(1);
console.log(`checked ${artifact.recitationsChecked} recitations, ${artifact.ayahsChecked} ayah segments in ${secs}s`);
console.log(`allowlist: ${allowlist.length}`);
if (unverified.length) console.log(`unverified (throttled, not judged): ${unverified.length}`);
if (rejected.length) {
  console.log(`rejected: ${rejected.length}`);
  for (const r of rejected.slice(0, 10)) console.log(`  ${r.code}: ${r.reason} — ${r.failures[0]}`);
}
console.log('verdict written to ' + OUT);
if (STRICT && rejected.length) {
  const examples = rejected.slice(0, 3).map((item) => item.code).join(", ");
  reportFailure(`Strict verification rejected ${rejected.length} of ${results.length} recitations after checking ${artifact.ayahsChecked} ayah segments. Review the rejected timing sets and detailed reasons in the verdict artifact, correct or re-check source data, then rerun. Example recitation codes: ${examples || "none"}.`);
  process.exit(1);
}
process.exit(0);
