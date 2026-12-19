import assert from 'node:assert/strict';
import test from 'node:test';
import { MIN_OFFLINE_PAGE_SIZE, retryPageSize } from '../lib/offline-export-keyset.mjs';

// The two failures this answers look nothing alike - a 57014 from the database and a client timeout -
// but they cost the same thing: the walk dies and the pack is never written, because the pack is
// written once at the end. On 2026-12-19 the hadith walk lost a whole refresh to one page that did
// not answer within 120 s. The rule is one rule, so it is tested once, here.

test('a page that failed at 250 is retried at 125', () => {
  assert.equal(retryPageSize(250), 125);
});

test('halving continues while there is a smaller page to ask for', () => {
  assert.equal(retryPageSize(125), 62);
  assert.equal(retryPageSize(62), 31);
});

test('a size that would fall below the floor stops at the floor', () => {
  assert.equal(retryPageSize(50), MIN_OFFLINE_PAGE_SIZE);
  assert.equal(retryPageSize(26), MIN_OFFLINE_PAGE_SIZE);
});

test('at the floor there is no smaller page, so the run fails loudly', () => {
  assert.equal(retryPageSize(MIN_OFFLINE_PAGE_SIZE), null);
  assert.equal(retryPageSize(1), null);
});

test('a size that is not a number does not become a retry', () => {
  assert.equal(retryPageSize(Number.NaN), null);
  assert.equal(retryPageSize(undefined), null);
});
