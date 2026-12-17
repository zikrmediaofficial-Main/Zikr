"use client";

import { useMemo, useState } from "react";

import {
  collectionHasNoFilmablePick,
  filmableQuranCollections,
  QURAN_COLLECTION_GROUPS,
  quranAyahLabel,
  recommendedPick,
  type QuranCollection,
  type QuranCollectionGroupId,
  type QuranCollectionPick,
} from "@/features/videos/data/curated-quran-collections";

/**
 * اختيار الآية بمجموعات جاهزة.
 *
 * The operator no longer types a surah and an ayah number: he picks the moment
 * (a situation, a feeling, a time, a topic), the page offers one collection per
 * moment with a recommended verse and the reason it fits, and the verse text
 * still comes from the mushaf through the existing source API. Nothing here
 * writes or paraphrases Quranic text.
 */

export type QuranVerseSelection = { surahId: number; ayahNumber: number };

type Props = {
  selected: QuranVerseSelection | null;
  /** `${surahId}:${ayahNumber}` while its text is loading, so the row can say so. */
  loadingRef: string | null;
  onPick: (pick: QuranCollectionPick, collection: QuranCollection) => void;
  disabled?: boolean;
};

export default function QuranVersePicker({
  selected,
  loadingRef,
  onPick,
  disabled = false,
}: Props) {
  const [group, setGroup] = useState<QuranCollectionGroupId>("situation");
  const [openId, setOpenId] = useState<string>(() => {
    const first = filmableQuranCollections().find(
      (collection) => collection.group === "situation" && !collectionHasNoFilmablePick(collection),
    );
    return first?.id ?? "";
  });

  const collections = useMemo(
    // Only verses whose surah has a bundled recitation can become a film, so the picker offers those and
    // nothing else. The filter lives in filmableQuranCollections() so this list and the matcher's cannot
    // drift apart again. A shelf with nothing to offer is dropped here: it used to reach the grid, and
    // labelling its recommended verse - which is nothing - crashed the module.
    () =>
      filmableQuranCollections().filter(
        (collection) => collection.group === group && !collectionHasNoFilmablePick(collection),
      ),
    [group]
  );
  const openCollection = collections.find((collection) => collection.id === openId) ?? null;

  function isSelected(pick: QuranCollectionPick) {
    return Boolean(selected) && selected!.surahId === pick.surahId && selected!.ayahNumber === pick.ayahNumber;
  }

  return (
    <div className="space-y-4" dir="rtl">
      <div
        role="tablist"
        aria-label="مجموعات الآيات"
        className="grid grid-cols-2 gap-2 sm:grid-cols-4"
      >
        {QURAN_COLLECTION_GROUPS.map((item) => {
          const active = group === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setGroup(item.id);
                const first = filmableQuranCollections().find(
                  (collection) => collection.group === item.id && !collectionHasNoFilmablePick(collection),
                );
                setOpenId(first?.id ?? "");
              }}
              className="rounded-xl border px-3 py-2.5 text-right transition"
              style={{
                borderColor: active ? "var(--s-accent)" : "var(--s-line)",
                background: active ? "var(--s-accent-soft)" : "transparent",
              }}
            >
              <span
                className="block text-sm font-bold"
                style={{ color: active ? "var(--s-accent-strong)" : "var(--s-ink)" }}
              >
                {item.title}
              </span>
              <span className="mt-0.5 block text-[11px] leading-5" style={{ color: "var(--s-ink-faint)" }}>
                {item.question}
              </span>
            </button>
          );
        })}
      </div>

      {collections.length === 0 && (
        <p className="rounded-xl border px-3 py-2.5 text-xs leading-6" style={{ borderColor: "var(--s-line)", color: "var(--s-ink-faint)" }}>
          هذه المجموعة كلها آيات من سور بلا تلاوة محفوظة بعد، فلا يوجد فيها ما يمكن تصويره الآن.
        </p>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        {collections.map((collection) => {
          const recommended = recommendedPick(collection);
          const open = collection.id === openId;
          const pickedHere = collection.picks.some(isSelected);
          return (
            <div
              key={collection.id}
              className="overflow-hidden rounded-xl border transition"
              style={{
                borderColor: pickedHere ? "var(--s-accent)" : open ? "var(--s-line-strong)" : "var(--s-line)",
                background: open ? "var(--s-panel-sunk)" : "transparent",
              }}
            >
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenId(open ? "" : collection.id)}
                className="flex w-full items-start justify-between gap-2 px-3 py-2.5 text-right"
              >
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-bold" style={{ color: "var(--s-ink)" }}>
                      {collection.title}
                    </span>
                    {pickedHere && (
                      <span
                        className="rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                        style={{ background: "var(--s-accent)", color: "var(--s-accent-ink)" }}
                      >
                        مختارة
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-5" style={{ color: "var(--s-ink-faint)" }}>
                    {collection.hint}
                  </span>
                  {!open && recommended && (
                    <span className="mt-1 block text-[11px]" style={{ color: "var(--s-ink-soft)" }}>
                      المقترح: {quranAyahLabel(recommended)}
                    </span>
                  )}
                </span>
                <span
                  aria-hidden="true"
                  className="mt-0.5 shrink-0 text-xs"
                  style={{ color: "var(--s-ink-faint)" }}
                >
                  {open ? "▲" : "▼"}
                </span>
              </button>

              {open && (
                <ul className="space-y-1.5 px-2 pb-2.5">
                  {collection.picks.map((pick) => {
                    const picked = isSelected(pick);
                    const ref = `${pick.surahId}:${pick.ayahNumber}`;
                    const loading = loadingRef === ref;
                    return (
                      <li key={ref}>
                        <button
                          type="button"
                          disabled={disabled || loading}
                          aria-pressed={picked}
                          onClick={() => onPick(pick, collection)}
                          className="w-full rounded-lg border px-2.5 py-2 text-right transition disabled:opacity-60"
                          style={{
                            borderColor: picked ? "var(--s-accent)" : "var(--s-line)",
                            background: picked ? "var(--s-accent-soft)" : "var(--s-panel)",
                          }}
                        >
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[13px] font-bold" style={{ color: "var(--s-ink)" }}>
                              {quranAyahLabel(pick)}
                            </span>
                            {pick.recommended && (
                              <span
                                className="rounded-full border px-1.5 py-0.5 text-[10px] font-bold"
                                style={{
                                  borderColor: "var(--s-accent)",
                                  color: "var(--s-accent-strong)",
                                }}
                              >
                                مقترح
                              </span>
                            )}
                            {pick.label && (
                              <span className="text-[10px]" style={{ color: "var(--s-ink-faint)" }}>
                                {pick.label}
                              </span>
                            )}
                            {loading && (
                              <span className="text-[10px]" style={{ color: "var(--s-accent-strong)" }}>
                                جارٍ تحميل النص…
                              </span>
                            )}
                            {picked && !loading && (
                              <span className="text-[10px] font-bold" style={{ color: "var(--s-accent-strong)" }}>
                                ✓ في الطلب
                              </span>
                            )}
                          </span>
                          <span
                            className="mt-1 block text-[11px] leading-5"
                            style={{ color: "var(--s-ink-soft)" }}
                          >
                            {pick.reason}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      {openCollection && (
        <p className="text-[11px] leading-6" style={{ color: "var(--s-ink-faint)" }}>
          النص العثماني والتلاوة يُحمّلان من المصحف المخزن عند اختيار الآية، ويُعاد
          التحقق منهما وقت الرندر. لا يمكن تعديل نص الآية يدويًا.
        </p>
      )}
    </div>
  );
}
