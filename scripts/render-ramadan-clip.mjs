/**
 * Renders one Ramadan daily clip, the same way every time.
 *
 *   node scripts/render-ramadan-clip.mjs --day 1 --out /downloads/ramadan-day1.mp4
 *
 * Why a script and not the studio: the studio's caption font was Noto Naskh Arabic,
 * which has no glyphs for the Uthmani marks these verses carry. libass then fell
 * back per glyph and the letters came apart, so «الَّذِينَ» and «الصِّيَامُ» stopped
 * reading as words. This script sets the caption in Noto Naskh Arabic, which is
 * vendored at public/fonts, and points libass at that directory. The studio path now
 * makes the same choice (see resolveVideoComposition in video-composition.ts), so a
 * studio render and this script should produce the same caption.
 *
 * The recipe, fixed here so the thirtieth clip matches the first:
 *   - background: public/video/templates/lantern-glow.svg, rasterised at 1080x1920
 *   - a blurred dark band behind the text, so the verse holds contrast over the glow
 *   - slow push-in to 1.10 across the clip
 *   - ASS at 1080x1920: the verse in the column left of the small lantern, sized
 *     to fit it, reference 56, credit 44
 *   - recitation delayed 1.1 s, 1.5 s of quiet after it
 *   - H.264 CRF 20, AAC 128k, faststart
 *
 * The verse text comes from content/tafsir/juz-ayahs.json, the same data the mushaf
 * and the tafsir pages read, and the recitation from everyayah (Mishary Alafasy).
 * Nothing is typed from memory.
 */
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const ROOT = path.resolve(new URL("..", import.meta.url).pathname);
const RECITER = { id: "Alafasy_128kbps", labelAr: "مشاري العفاسي" };
const FONT_DIR = path.join(ROOT, "public", "fonts");

function arg(name, fallback = null) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

function assTime(seconds) {
  const whole = Math.max(0, seconds);
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = (whole % 60).toFixed(2).padStart(5, "0");
  return `${h}:${String(m).padStart(2, "0")}:${s}`;
}

async function planForDay(day) {
  const source = await readFile(path.join(ROOT, "src/features/ramadan/data/ramadan-clips.ts"), "utf8");
  const rows = [...source.matchAll(/day: (\d+), titleAr: "([^"]+)", titleEn: "[^"]*", hookAr: "([^"]+)", hookEn: "[^"]*", reference: "(\d+):(\d+)"/g)]
    .map((match) => ({ day: Number(match[1]), titleAr: match[2], hookAr: match[3], surah: Number(match[4]), ayah: Number(match[5]) }));
  const row = rows.find((entry) => entry.day === day);
  if (!row) throw new Error(`no clip plan for day ${day}`);
  return row;
}

async function verseText(surah, ayah) {
  const juz = JSON.parse(await readFile(path.join(ROOT, "content/tafsir/juz-ayahs.json"), "utf8"));
  for (const key of Object.keys(juz)) {
    const hit = juz[key].ayahs.find((entry) => entry.s === surah && entry.a === ayah);
    if (hit) return hit.t;
  }
  throw new Error(`the mushaf data has no ${surah}:${ayah}`);
}

/**
 * The recording, fetched fresh into this run's work directory.
 *
 * It used to live in `.cache/ramadan-audio`, by name, forever. everyayah is a Quran
 * Foundation audio host, and the Developer Terms put a one-week ceiling on a copy kept
 * on a developer's machine ("Files past an applicable limit must be deleted; stopping
 * playback is not sufficient" - §3.1). A cache git cannot see is a cache review cannot
 * see, so the copy now lives exactly as long as the render does and is removed with the
 * work directory. The worker has always done this (mkdtemp + rm in a finally block);
 * this script now inherits the same discipline rather than inventing its own.
 *
 * The provenance is returned, not swallowed: the script used to fetch by name and keep
 * no record of which file it used, which is the shape of the بدر problem. Every run now
 * writes the host, the URL and the fetch date beside the film.
 */
async function recitation(surah, ayah, work) {
  const stem = `${String(surah).padStart(3, "0")}${String(ayah).padStart(3, "0")}`;
  const file = path.join(work, `${RECITER.id}-${stem}.mp3`);
  const url = `https://everyayah.com/data/${RECITER.id}/${stem}.mp3`;
  const fetchedAt = new Date().toISOString();
  const response = await fetch(url);
  if (!response.ok) throw new Error(`recitation ${surah}:${ayah} answered ${response.status}`);
  await writeFile(file, Buffer.from(await response.arrayBuffer()));
  return { file, url, host: new URL(url).hostname, fetchedAt };
}

async function background(outPath) {
  const svg = await readFile(path.join(ROOT, "public/video/templates/lantern-glow.svg"), "utf8");
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
    await page.setContent(`<html><body style="margin:0;background:#061A18">${svg}</body></html>`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: outPath });
  } finally {
    await browser.close();
  }
}


/**
 * Real widths from the vendored font, measured in a headless page. Guessing from the
 * letter count was wrong by enough to put a line on the small lantern: Scheherazade
 * sets some verses half again as wide as others of the same length.
 */
async function makeMeasurer() {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const fontUrl = `file://${path.join(FONT_DIR, "NotoNaskhArabic-Regular.ttf")}`;
  await page.setContent(
    `<html><head><style>@font-face{font-family:VerseFont;src:url("${fontUrl}");}</style></head><body></body></html>`,
  );
  await page.evaluate(() => document.fonts.ready);
  return {
    // widths[size][word], in px, for the whole word list at every candidate size
    widths: (words, sizes) =>
      page.evaluate(({ words, sizes }) => {
        const context = document.createElement("canvas").getContext("2d");
        return sizes.map((size) => {
          context.font = `${size}px VerseFont`;
          return words.map((word) => context.measureText(word).width);
        });
      }, { words, sizes }),
    close: () => browser.close(),
  };
}

async function buildAss({ verse, surah, ayah, duration, measure }) {
  // The verse lives in the column to the left of the small lantern, so the lantern
  // keeps the right edge of the frame to itself and no letter ever lands on it.
  // These are the measured bounds of the two lanterns in the background: the big one
  // spans x 264..486 down to y 922, the small one x 763..907 down to y 1088. The
  // column starts below the big lantern and stops above the reference line.
  const BAND_LEFT = 60;
  const BAND_RIGHT = 733;
  const BAND_TOP = 950;
  const BAND_BOTTOM = 1450;
  const BAND_WIDTH = BAND_RIGHT - BAND_LEFT;
  // libass sets a font much smaller than the same point size in CSS: Scheherazade's em
  // box carries the Quranic marks, so at Fontsize 100 it draws 0.373 of what a canvas
  // measures at 100px. Measured once against a rendered frame, not assumed.
  const ASS_SCALE = 0.373;
  const LINE_HEIGHT = 0.95;
  const BAND_CENTRE_X = Math.round((BAND_LEFT + BAND_RIGHT) / 2);

  const layoutLines = (words, widths, space, limit) => {
    const lines = [];
    let current = [];
    let used = 0;
    words.forEach((word, index) => {
      const width = widths[index];
      const candidate = current.length ? used + space + width : width;
      if (current.length && candidate > limit) {
        lines.push(current);
        current = [word];
        used = width;
      } else {
        current.push(word);
        used = candidate;
      }
    });
    if (current.length) lines.push(current);
    return lines;
  };

  // The largest type that fits the column, broken here rather than stretched: Arabic
  // is not set by pulling the letters apart, and the column keeps every letter off the
  // small lantern.
  const fitCard = async (words) => {
    const sizes = [];
    for (let size = 112; size >= 56; size -= 2) sizes.push(size);
    const measured = await measure(words.concat(" "), sizes);
    for (let index = 0; index < sizes.length; index += 1) {
      const size = sizes[index];
      const space = measured[index][measured[index].length - 1];
      const widths = measured[index].map((width) => width * ASS_SCALE);
      const lines = layoutLines(words, widths, space * ASS_SCALE, BAND_WIDTH - 16);
      if (lines.length <= 6 && lines.length * LINE_HEIGHT * size <= BAND_BOTTOM - BAND_TOP) {
        return { lines: lines.map((line) => line.join(" ")), size };
      }
    }
    return null;
  };

  const splitPages = (pageCount) => {
    const pages = [];
    const remaining = [...verse.split(/\s+/)];
    for (let page = 0; page < pageCount && remaining.length; page += 1) {
      const budget = Math.ceil(remaining.join(" ").length / (pageCount - page));
      const taken = [];
      while (remaining.length) {
        const next = taken.length ? `${taken.join(" ")} ${remaining[0]}` : remaining[0];
        if (taken.length && next.length > budget) break;
        taken.push(remaining.shift());
      }
      pages.push(taken);
    }
    return pages;
  };

  // The type size is the thing worth protecting: a longer verse takes another card
  // rather than shrinking. Cards go up to six, and only then does the size come down.
  const TARGET_SIZE = 108;
  let cards = null;
  let fallback = null;
  let fallbackSize = 0;
  for (let pageCount = 1; pageCount <= 6; pageCount += 1) {
    const fitted = [];
    for (const page of splitPages(pageCount)) fitted.push(await fitCard(page));
    if (!fitted.every(Boolean)) continue;
    const smallest = Math.min(...fitted.map((card) => card.size));
    if (!fallback || smallest > fallbackSize) {
      fallback = fitted;
      fallbackSize = smallest;
    }
    if (smallest >= TARGET_SIZE) {
      cards = fitted;
      break;
    }
  }
  cards = cards ?? fallback;
  if (!cards) throw new Error("the verse does not fit six cards");

  console.log(`  ${cards.length} card(s) at ${cards.map((card) => card.size).join("/")} px`);
  const first = 1.1;
  const last = duration - 1;
  const slice = (last - first) / cards.length;
  const verseEvents = cards.map((card, index) => {
    const from = first + index * slice;
    const to = index === cards.length - 1 ? last : from + slice;
    return `Dialogue: 0,${assTime(from)},${assTime(to)},Verse${index},,0,0,0,,{\\pos(${BAND_CENTRE_X},${BAND_TOP})\\fad(300,300)\\q2}${card.lines.join("\\N")}`;
  });
  const verseStyles = cards.map((card, index) => `Style: Verse${index},Noto Naskh Arabic,${card.size},&H00F8F3E8,&H00F8F3E8,&H00102420,&H8C000000,0,0,0,0,100,100,0,0,1,3,0,8,70,70,0,1`);

  const header = [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: 1080",
    "PlayResY: 1920",
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "YCbCr Matrix: TV.709",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    ...verseStyles,
    "Style: Ref,Noto Naskh Arabic,56,&H00B3D7E6,&H00B3D7E6,&H00102420,&H8C000000,0,0,0,0,100,100,0,0,1,2.5,0,5,70,70,0,1",
    "Style: Credit,Noto Sans Arabic,44,&H00F6F0E5,&H00F6F0E5,&H00102420,&H00000000,0,0,0,0,100,100,0,0,3,12,0,5,70,70,0,1",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  const events = [
    ...verseEvents,
    `Dialogue: 0,${assTime(1.5)},${assTime(duration - 1)},Ref,,0,0,0,,{\\pos(540,1520)\\fad(350,350)}سورة ${await surahName(surah)} — الآية ${ayah}`,
    `Dialogue: 0,${assTime(1.5)},${assTime(duration - 1)},Credit,,0,0,0,,{\\pos(540,1630)\\fad(400,400)}تلاوة: ${RECITER.labelAr} · ذِكر`,
  ];
  return header.concat(events).join("\n");
}

let surahNames = null;
async function surahName(id) {
  if (!surahNames) {
    const bundle = JSON.parse(await readFile(path.join(ROOT, "content/mushaf/bundle.json"), "utf8"));
    surahNames = new Map(bundle.index.surahs.map((surah) => [surah.id, surah.name]));
  }
  return surahNames.get(id) ?? `السورة ${id}`;
}

async function main() {
  const day = Number(arg("day"));
  if (!Number.isInteger(day) || day < 1 || day > 30) throw new Error("--day must be 1..30");
  const out = arg("out", path.join(ROOT, `ramadan-day-${day}.mp4`));

  const plan = await planForDay(day);
  const verse = await verseText(plan.surah, plan.ayah);

  const work = await mkdtemp(path.join(tmpdir(), "ramadan-clip-"));
  try {
    const audio = await recitation(plan.surah, plan.ayah, work);
    const bg = path.join(work, "background.png");
    await background(bg);

    const { stdout: probe } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", audio.file]);
    const audioSeconds = Number(probe.trim());
    if (!Number.isFinite(audioSeconds) || audioSeconds <= 0) throw new Error("the recitation has no measurable duration");

    const lead = 1.1;
    const tail = 1.5;
    const duration = Number((lead + audioSeconds + tail).toFixed(2));
    const frames = Math.round(duration * 30);

    const measurer = await makeMeasurer();
    const assPath = path.join(work, "captions.ass");
    const ass = await buildAss({ verse, surah: plan.surah, ayah: plan.ayah, duration, measure: measurer.widths });
    await measurer.close();
    await writeFile(assPath, ass, "utf8");

    // The band behind the text: a black rectangle blurred into the background, so the
    // verse keeps its contrast where it crosses the lantern glow.
    const filter = [
      "[0:v][1:v]overlay=0:0",
      `zoompan=z='min(1.0+0.00035*on,1.10)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1080x1920:fps=30`,
      `ass=${assPath}:fontsdir=${FONT_DIR}`,
    ].join(",");

    await run("ffmpeg", [
      "-hide_banner", "-loglevel", "error", "-y",
      "-loop", "1", "-framerate", "30", "-i", bg,
      "-f", "lavfi", "-i", `color=c=black@0.0:s=1080x1920:d=1,format=rgba,drawbox=x=20:y=920:w=760:h=560:color=black@0.55:t=fill,gblur=sigma=40`,
      "-i", audio.file,
      "-filter_complex", `${filter}[v];[2:a]adelay=${Math.round(lead * 1000)}|${Math.round(lead * 1000)},apad[a]`,
      "-map", "[v]", "-map", "[a]",
      "-t", String(duration),
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart",
      out,
    ]);

    const { stdout: summary } = await run("ffprobe", [
      "-v", "error", "-show_entries", "format=duration,size", "-of", "default=nw=1", out,
    ]);
    const digest = createHash("sha256").update(await readFile(out)).digest("hex").slice(0, 16);
    // The source record: which host, which file, fetched when, and which film it went into.
    const provenance = {
      day,
      reference: `${plan.surah}:${plan.ayah}`,
      recitation: { reciter: RECITER.labelAr, host: audio.host, url: audio.url, fetchedAt: audio.fetchedAt },
      licence: "Quran Foundation Developer Terms - credit Quran Foundation and the reciter; do not rehost; no copy kept beyond 1 week",
      video: { path: out, sha256: digest },
      renderedAt: new Date().toISOString(),
    };
    await writeFile(`${out}.source.json`, JSON.stringify(provenance, null, 2) + "\n", "utf8");
    console.log(`day ${day}: ${plan.surah}:${plan.ayah} — ${plan.titleAr}`);
    console.log(summary.trim());
    console.log(`sha256:${digest}  ${out}`);
    console.log(`source: ${audio.url} (${audio.host}) fetched ${audio.fetchedAt}`);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

await main();
