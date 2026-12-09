#!/usr/bin/env node
/**
 * Guards the file-based articles: every file parses, has the fields the pages
 * need, a unique slug, and a body long enough to be published.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const MIN_PUBLISHED_CHARS = 1800;
const DIR = path.join(process.cwd(), 'content', 'articles');
const files = (await readdir(DIR)).filter((f) => f.endsWith('.json'));

const problems = [];
const slugs = new Set();
let published = 0, drafts = 0, shortest = Infinity;

for (const file of files) {
  let row;
  try { row = JSON.parse(await readFile(path.join(DIR, file), 'utf8')); }
  catch (e) { problems.push(`${file}: not valid JSON`); continue; }
  if (!row.slug) problems.push(`${file}: missing slug`);
  if (row.slug && slugs.has(row.slug)) problems.push(`${file}: duplicate slug ${row.slug}`);
  if (row.slug) slugs.add(row.slug);
  if (!row.title_ar) problems.push(`${file}: missing title_ar`);
  const body = (row.content_ar ?? '').trim();
  if (row.published === true) {
    published += 1;
    shortest = Math.min(shortest, body.length);
    if (body.length < MIN_PUBLISHED_CHARS) problems.push(`${file}: published but only ${body.length} chars`);
    if (!row.category_id) problems.push(`${file}: published with no category`);
  } else drafts += 1;
}

const summary = { files: files.length, published, drafts, shortest_published_chars: shortest, problems: problems.length };
console.log(JSON.stringify({ ...summary, sample: problems.slice(0, 15) }, null, 2));
if (problems.length) process.exitCode = 1;
