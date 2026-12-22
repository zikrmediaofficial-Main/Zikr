import assert from 'node:assert/strict';
import { pickMessage, promptMessages, WAIT, type ShelfMessage } from '../../src/features/spiritual-ai/private-items/messages';
import { showLaylShelf } from '../../src/features/spiritual-ai/private-items/placement';
import { parseItem } from '../../src/features/spiritual-ai/private-items/store';

for (const path of ['/', '/en', '/kids/games', '/en/kids/videos', '/sections/read', '/en/quran']) assert.equal(showLaylShelf(path), true, path);
for (const path of ['/en/kids/alexandria-taxi', '/admin', '/admin/video/requests/7d877d47-c03f-47f3-9d84-6d6f075c3ef8', '/en/admin/video/requests/7d877d47-c03f-47f3-9d84-6d6f075c3ef8', '/en/auth/login', '/mushaf', '/en/mushaf/2', '/quran/2/255', '/en/spiritual-ai', '/en/tiyar']) assert.equal(showLaylShelf(path), false, path);
const note: ShelfMessage = { id: 'note1', body: 'test note', kind: 'note' };
const prompts = promptMessages(false);
const now = 2_000_000_000_000;
assert.deepEqual(pickMessage([note], prompts, { last: 0, dismissed: {} }, now), note);
assert.equal(pickMessage([note], prompts, { last: now - WAIT + 1, dismissed: {} }, now), undefined);
assert.notEqual(pickMessage([note], prompts, { last: 0, dismissed: {note1: { times: 1, at: now - WAIT }} }, now)?.id, note.id);
assert.notEqual(pickMessage([note], prompts, { last: 0, dismissed: {note1: { times: 2, at: 0 }} }, now)?.id, note.id);
assert.ok(prompts.every(item => item.source && item.href));
assert.equal(parseItem({ kind: 'agreement', body: ' Test ', show_on_page: true })?.show_on_page, false);
assert.equal(parseItem({ kind: 'note', body: ' Test ', show_on_page: true })?.body, 'Test');
assert.equal(parseItem({ kind: 'reminder', body: ' Test ' }), null);
console.log('Layl placement, provenance, card dismissal and item validation passed.');
