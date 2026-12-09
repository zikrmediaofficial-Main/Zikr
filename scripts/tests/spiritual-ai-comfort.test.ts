import assert from 'node:assert/strict';
import { detectComfortState } from '../../src/features/spiritual-ai/services/comfort';

// A question names a state or it does not. «أهم دروسها» contains «هم», and matching that
// substring put verses about grief under a question about a battle.
assert.equal(
  detectComfortState('ما قصة غزوة بدر وما أهم دروسها؟'),
  null,
  'a battle question carries no comfort state',
);
assert.equal(
  detectComfortState('أشعر بالحزن والضيق هذه الأيام ولا أعرف ماذا أفعل')?.id,
  'sadness',
  'a distress question still carries the sadness state and its ayat',
);
assert.equal(
  detectComfortState('عندي قلق شديد من المستقبل وأفكاري لا تهدأ')?.id,
  'anxiety',
  'an anxiety question still carries the anxiety state',
);

console.log('Comfort state keyword matching passed.');
