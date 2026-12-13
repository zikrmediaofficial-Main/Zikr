import assert from "node:assert/strict";
import { RADIO_CHANNELS, getRadioChannels } from "../../src/features/audio/services/radio";

const channels = getRadioChannels();
assert.ok(channels.length >= 10, "the radio list must keep a real choice of stations");

const ids = new Set<string>();
const urls = new Set<string>();
for (const channel of channels) {
  assert.ok(channel.id.trim().length > 0, "every station needs an id");
  assert.equal(ids.has(channel.id), false, `duplicate station id: ${channel.id}`);
  ids.add(channel.id);
  assert.ok(channel.name.trim().length > 0, `station ${channel.id} needs a name`);
  assert.ok(channel.description.trim().length > 0, `station ${channel.id} needs a description`);
  assert.ok(channel.tags.length > 0, `station ${channel.id} needs tags`);
  assert.ok(channel.category === "quran" || channel.category === "reciter");
  // A browser blocks a mixed-content stream on an https page, so every station
  // must be https and no station may be listed twice under two ids.
  assert.ok(channel.streamUrl.startsWith("https://"), `${channel.id} must stream over https`);
  assert.equal(urls.has(channel.streamUrl), false, `duplicate stream url: ${channel.streamUrl}`);
  urls.add(channel.streamUrl);
  if (channel.fallbackStreamUrl) {
    assert.ok(channel.fallbackStreamUrl.startsWith("https://"), `${channel.id} fallback must be https`);
    assert.notEqual(channel.fallbackStreamUrl, channel.streamUrl, `${channel.id} fallback must differ`);
  }
}

// Every station can recover: either a second host, or the player advances to the
// next station in the list (which the page does when no fallback exists).
assert.ok(channels.length > 1, "the player needs another station to fall back to");
console.log("radio channel contracts passed");

// The English page is the same stations, so every station carries English copy too, and
// it is written rather than the Arabic reused. The descriptions must also differ from each
// other: the content library shipped English prose that was one sentence repeated across
// every row, which passes a "has English" check and fails every reader.
const ARABIC_TEXT = /[\u0600-\u06FF]/;
const englishDescriptions = new Set<string>();
for (const channel of channels) {
  assert.ok(channel.nameEn.trim().length > 0, `station ${channel.id} needs an English name`);
  assert.ok(!ARABIC_TEXT.test(channel.nameEn), `station ${channel.id} English name still carries Arabic`);
  assert.ok(channel.descriptionEn.trim().length > 20, `station ${channel.id} needs a real English description`);
  assert.ok(!ARABIC_TEXT.test(channel.descriptionEn), `station ${channel.id} English description still carries Arabic`);
  assert.ok(channel.tagsEn.length > 0, `station ${channel.id} needs English tags`);
  for (const tag of channel.tagsEn) {
    assert.ok(!ARABIC_TEXT.test(tag), `station ${channel.id} English tag still carries Arabic: ${tag}`);
  }
  englishDescriptions.add(channel.descriptionEn);
}
assert.equal(
  englishDescriptions.size,
  channels.length,
  "two stations share one English description, so it is filler rather than a description",
);
