"use client";

import { useMemo, useState } from "react";

import {
  filmableQuranCollections,
  QURAN_COLLECTION_GROUPS,
  quranAyahLabel,
  recommendedPick,
} from "@/features/videos/data/curated-quran-collections";
import {
  deriveRequestText,
  isConfidentMatch,
  matchQuranCollections,
  type QuranCollectionMatch,
} from "@/features/videos/data/quran-collection-match";

/**
 * اكتب الموقف، واحصل على مجموعة وآية.
 *
 * This is the joint the studio was missing: before it, an operator who knew the moment he wanted
 * to film still had to browse four tabs and open shelves until one fitted. He types the moment in
 * his own words - Egyptian, not a press release - and the page names the shelf. He still chooses
 * the verse; nothing here writes or selects Quranic text, and the matcher can only ever answer with
 * a shelf whose picks were already checked against the mushaf.
 *
 * When the words are thin, it says so and shows the nearest shelves instead of the least-bad match,
 * because a confident wrong shelf is the one failure this path cannot take back.
 */
export default function QuranSituationMatcher({
  disabled = false,
  onApply,
}: {
  disabled?: boolean;
  onApply: (match: QuranCollectionMatch) => void | Promise<void>;
}) {
  const [situation, setSituation] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const ready = situation.trim().length >= 3;
  const matches = useMemo(() => (ready ? matchQuranCollections(situation, 3) : []), [situation, ready]);
  const confident = isConfidentMatch(matches);
  const shown = confident ? matches.slice(0, 1) : matches;

  async function apply(match: QuranCollectionMatch) {
    setBusyId(match.collection.id);
    try {
      await onApply(match);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="rounded-2xl border p-3" style={{ borderColor: "var(--s-line)", background: "var(--s-panel-sunk)" }}>
      <label htmlFor="quran-situation" className="block text-sm font-bold" style={{ color: "var(--s-ink)" }}>
        اكتب الموقف بكلماتك
      </label>
      <p className="mt-1 text-[11px] leading-5" style={{ color: "var(--s-ink-faint)" }}>
        بالعامية أو بالفصحى: «قلقان على ابني»، «مش قادر أنام»، «خايف من بكرة». نرشّح لك مجموعة،
        وأنت تختار الآية منها.
      </p>
      <textarea
        id="quran-situation"
        value={situation}
        onChange={(event) => setSituation(event.target.value)}
        rows={2}
        maxLength={240}
        disabled={disabled}
        className="mt-2 w-full resize-none rounded-xl border px-3 py-2 text-sm leading-7 outline-none"
        style={{ borderColor: "var(--s-line-strong)", background: "var(--s-panel)", color: "var(--s-ink)" }}
        placeholder="قلقان على ابني ومش عارف أطمن"
      />

      {ready && matches.length === 0 && (
        <div className="mt-3 space-y-2">
          <p className="text-[12px] font-bold" style={{ color: "var(--s-warn, #8a4b12)" }}>
            لم نجد مجموعة قريبة من هذه الكلمات. هذه هي الزوايا الأربع وأقرب مجموعتين في كل زاوية،
            واختيارك منها لا يقل عن الترشيح.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {QURAN_COLLECTION_GROUPS.map((group) => (
              <div key={group.id} className="rounded-xl border p-2" style={{ borderColor: "var(--s-line)" }}>
                <p className="text-[11px] font-bold" style={{ color: "var(--s-ink-soft)" }}>
                  {group.title} — {group.question}
                </p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {filmableQuranCollections().filter((collection) => collection.group === group.id && collection.picks.length > 0)
                    .slice(0, 2)
                    .map((collection) => (
                      <button
                        key={collection.id}
                        type="button"
                        disabled={disabled || busyId !== null}
                        onClick={() =>
                          void apply({
                            collection,
                            score: 0,
                            matched: [],
                            pick: recommendedPick(collection),
                          })
                        }
                        className="rounded-lg border px-2 py-1 text-[11px]"
                        style={{ borderColor: "var(--s-line)", color: "var(--s-ink-soft)" }}
                      >
                        {collection.title}
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {shown.length > 0 && (
        <div className="mt-3 space-y-2">
          <p className="text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
            {confident
              ? "طابقنا مجموعة واحدة بثقة:"
              : "أقرب المجموعات — اختر واحدة، ولا نفترض أننا عرفنا:"}
          </p>
          {shown.map((match) => {
            const pick = match.pick ?? recommendedPick(match.collection);
            const text = deriveRequestText(match);
            const busy = busyId === match.collection.id;
            return (
              <div
                key={match.collection.id}
                className="rounded-xl border p-2.5"
                style={{ borderColor: "var(--s-accent)", background: "var(--s-accent-soft)" }}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-bold" style={{ color: "var(--s-ink)" }}>
                    {match.collection.title}
                  </p>
                  <span className="text-[11px]" style={{ color: "var(--s-ink-faint)" }}>
                    {match.pick ? quranAyahLabel(match.pick) : ""}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-5" style={{ color: "var(--s-ink-soft)" }}>
                  {match.matched.length > 0
                    ? `لأنك كتبت: ${match.matched.join("، ")}.`
                    : match.collection.hint}
                </p>
                {match.pick?.reason && (
                  <p className="mt-1 text-[11px] leading-5" style={{ color: "var(--s-ink-soft)" }}>
                    {match.pick.reason}
                  </p>
                )}
                <p className="mt-1 text-[10px] leading-5" style={{ color: "var(--s-ink-faint)" }}>
                  العنوان المقترح: {text.title}
                </p>
                <button
                  type="button"
                  disabled={disabled || busyId !== null}
                  onClick={() => void apply(match)}
                  className="mt-2 rounded-lg px-3 py-1.5 text-xs font-bold disabled:opacity-60"
                  style={{ background: "var(--s-accent)", color: "#fff" }}
                >
                  {busy ? "جارٍ تحميل الآية…" : "استخدم هذه الآية وتابع"}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
