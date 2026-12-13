export type ShelfMessage = { id: string; kind: 'note' | 'dhikr' | 'dua'; body: string; source?: string; href?: string };
export const SHELF_REPLY = 'zikr:layl-reply';
const DAY = 24 * 60 * 60 * 1000;
export const WAIT = 4 * 60 * 60 * 1000;
export type Cadence = { last: number; dismissed: Record<string, { times: number; at: number }> };
export function pickMessage(notes: ShelfMessage[], prompts: ShelfMessage[], history: Cadence, now: number) {
  if (history.last > 0 && now - history.last < WAIT) return undefined;
  const eligible = (item: ShelfMessage) => {
    const dismissal = history.dismissed[item.id];
    return !dismissal || (dismissal.times < 2 && now - dismissal.at >= DAY);
  };
  const promptsToday = prompts.length ? [...prompts.slice(Math.floor(now / DAY) % prompts.length), ...prompts.slice(0, Math.floor(now / DAY) % prompts.length)] : [];
  // One message on a visit. A dismissal never advances to the next item immediately.
  return [...notes, ...promptsToday].find(eligible);
}
export function promptMessages(en: boolean): ShelfMessage[] {
  return [
    { id: 'bukhari-6405', kind: 'dhikr', body: en ? 'Take a quiet moment to say “Subḥānallāhi wa biḥamdih.”' : 'لو عندك لحظة هدوء، قول: سُبْحَانَ اللَّهِ وَبِحَمْدِهِ.', source: en ? 'Sahih al-Bukhari 6405' : 'صحيح البخاري 6405', href: 'https://sunnah.com/bukhari:6405' },
    { id: 'quran-20-114', kind: 'dua', body: en ? 'Before you start learning, you can ask: “My Lord, increase me in knowledge.”' : 'قبل ما تبدأ تتعلّم، ممكن تدعي: رَبِّ زِدْنِي عِلْمًا.', source: en ? 'Quran 20:114' : 'القرآن 20:114', href: '/quran/20/114' },
  ];
}
