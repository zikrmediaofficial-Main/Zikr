"use client";

import { useEffect, useMemo, useState } from "react";
import { CURATED_AUDIO_LIBRARY, curatedAudioText } from "@/lib/audio/curated-library";
import { FAJR_ADHAN } from "@/lib/audio/bundled-library";
import { useLanguage } from "@/components/layout/language-provider";
import { t, type MessageKey } from "@/lib/i18n/messages";
import { AudioLines, ExternalLink, Headphones, Mic2, Sparkles } from "lucide-react";
import {
  getAudioSettingsFromStorage,
  getSiteAudioChoiceKey,
  persistAudioSettings,
  registerAudioChoices,
  type AudioChoice,
  type AudioSlot,
} from "@/lib/audio/config";

type AudioKind = "adhan" | "salawat" | "dhikr";
type AudioAsset = {
  id: string;
  kind: AudioKind;
  title: string | null;
  url: string;
  isPrimary: boolean;
  isHuman: boolean;
  sourceUrl: string | null;
  sourceName: string | null;
  license: string | null;
  attribution: string | null;
};

type AudioResponse = {
  library?: AudioAsset[];
};

const DEFAULT_CURATED_KEYS = new Set([
  "adhan:beautiful",
  "salawat:muhammad-pbuh",
  "dhikr:subhanallah-1",
]);

/**
 * Recordings that ship with the app. They are not rows in the site catalogue,
 * so they are added to whatever the API returns instead of replacing it.
 */
function getBundledLibraryAssets(locale: "ar" | "en"): AudioAsset[] {
  return [{
    id: "curated:" + FAJR_ADHAN.key,
    kind: "adhan",
    title: locale === "en" ? FAJR_ADHAN.titleEn : FAJR_ADHAN.title,
    url: FAJR_ADHAN.webUrl,
    isPrimary: false,
    isHuman: true,
    sourceUrl: FAJR_ADHAN.sourceUrl,
    sourceName: FAJR_ADHAN.sourceName,
    license: FAJR_ADHAN.license,
    attribution: FAJR_ADHAN.attribution,
  }];
}

function getCuratedFallbackLibrary(locale: "ar" | "en"): AudioAsset[] {
  return [
    ...CURATED_AUDIO_LIBRARY.map(audio => ({
    id: "curated:" + audio.key,
    kind: audio.kind,
    title: curatedAudioText(audio, locale).title,
    url: audio.webUrl,
    isPrimary: DEFAULT_CURATED_KEYS.has(audio.key),
    isHuman: audio.human,
    sourceUrl: audio.sourceUrl,
    sourceName: audio.sourceName,
    license: locale === "en" ? (audio.licenseEn ?? audio.license) : audio.license,
    attribution: audio.attribution ?? null,
  })),
    ...getBundledLibraryAssets(locale),
  ];
}

const slotFor = (kind: AudioKind): AudioSlot => kind === "adhan" ? "prayer" : kind;

function toChoice(asset: AudioAsset, locale: "ar" | "en"): AudioChoice {
  return {
    key: getSiteAudioChoiceKey(asset.id),
    label: asset.title ?? t(locale, "audio.library.a-clip"),
    webUrl: asset.url,
    nativeFile: null,
    slot: slotFor(asset.kind),
    human: asset.isHuman,
    sourceUrl: asset.sourceUrl ?? undefined,
    license: asset.license ?? undefined,
  };
}

const GROUPS: Array<{ kind: AudioKind; labelKey: MessageKey; descriptionKey: MessageKey; icon: typeof Mic2 }> = [
  { kind: "adhan", labelKey: "audio.library.group-adhan", descriptionKey: "audio.library.group-adhan-description", icon: Mic2 },
  { kind: "salawat", labelKey: "audio.library.group-salawat", descriptionKey: "audio.library.group-salawat-description", icon: AudioLines },
  { kind: "dhikr", labelKey: "audio.library.group-dhikr", descriptionKey: "audio.library.group-dhikr-description", icon: Sparkles },
];

export function AudioLibrary() {
  const { locale, dir } = useLanguage();
  const [library, setLibrary] = useState<AudioAsset[]>(() => getCuratedFallbackLibrary(locale));
  const [selected, setSelected] = useState<Record<AudioSlot, string>>(() => getAudioSettingsFromStorage());
  const [failedAssets, setFailedAssets] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    fetch("/api/site-audio", { cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Site audio catalog is temporarily unavailable.");
        return await response.json() as AudioResponse;
      })
      .then(payload => {
        if (!active) return;
        const nextLibrary = payload.library?.length
          ? [...payload.library, ...getBundledLibraryAssets(locale)]
          : getCuratedFallbackLibrary(locale);
        registerAudioChoices(nextLibrary.map((asset) => toChoice(asset, locale)));
        setLibrary(nextLibrary);
        setSelected(getAudioSettingsFromStorage());
      })
      .catch(() => {
        if (!active) return;
        const fallback = getCuratedFallbackLibrary(locale);
        registerAudioChoices(fallback.map((asset) => toChoice(asset, locale)));
        setLibrary(fallback);
      });
    return () => { active = false; };
  }, []);

  const grouped = useMemo(
    () => new Map(GROUPS.map(group => [group.kind, library.filter(asset => asset.kind === group.kind)])),
    [library],
  );

  const choose = (asset: AudioAsset) => {
    const slot = slotFor(asset.kind);
    const next = persistAudioSettings({ ...selected, [slot]: getSiteAudioChoiceKey(asset.id) });
    setSelected(next);
  };

  return (
    <div className="space-y-6" dir={dir}>
      {GROUPS.map(group => {
        const Icon = group.icon;
        const items = grouped.get(group.kind) ?? [];
        return (
          <section key={group.kind} className="rounded-3xl border border-brand-gold/15 bg-black/20 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-brand-gold"><Icon className="h-5 w-5" /><span className="text-xs font-bold tracking-[0.18em]">{t(locale, group.labelKey)}</span></div>
                <p className="mt-2 text-sm leading-7 text-brand-cream/60">{t(locale, group.descriptionKey)}</p>
              </div>
              <span className="rounded-full border border-brand-gold/15 bg-brand-gold/5 px-3 py-1 text-[11px] text-brand-gold">{items.length} {t(locale, "audio.library.clips")}</span>
            </div>

            <div className="mt-5 grid gap-4 md:grid-cols-2">
              {items.map(asset => {
                const slot = slotFor(asset.kind);
                const key = getSiteAudioChoiceKey(asset.id);
                const activeChoice = selected[slot] === key;
                return (
                  <article key={asset.id} className={"rounded-2xl border p-4 transition " + (activeChoice ? "border-brand-gold/45 bg-brand-gold/5" : "border-brand-cream/10 bg-black/15")}>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-semibold text-brand-cream">{asset.title ?? t(locale, "audio.library.a-clip")}</h3>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-brand-cream/45">
                          {asset.isHuman && <span>{t(locale, "audio.library.human-voice")}</span>}
                          {asset.sourceName && <span>· {asset.sourceName}</span>}
                          {asset.attribution && <span>· {asset.attribution}</span>}
                          {asset.license && <span>· {asset.license}</span>}
                        </div>
                      </div>
                      {asset.isPrimary && <span className="rounded-full bg-brand-gold/15 px-2 py-0.5 text-[10px] font-bold text-brand-gold">{t(locale, "audio.library.default")}</span>}
                    </div>

                    <audio
                      controls
                      preload="metadata"
                      src={asset.url}
                      className="mt-4 h-10 w-full rounded-lg"
                      aria-label={t(locale, "audio.library.play") + (asset.title ?? t(locale, "audio.library.the-clip"))}
                      onError={() => setFailedAssets(current => ({ ...current, [asset.id]: true }))}
                      onCanPlay={() => setFailedAssets(current => {
                        if (!current[asset.id]) return current;
                        const next = { ...current };
                        delete next[asset.id];
                        return next;
                      })}
                    />
                    {failedAssets[asset.id] ? (
                      <p role="alert" className="mt-2 text-xs leading-6 text-red-300">
                        {t(locale, "audio.library.failed")}
                      </p>
                    ) : null}

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => choose(asset)}
                        disabled={Boolean(failedAssets[asset.id])}
                        className={"rounded-xl px-4 py-2 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-40 " + (activeChoice ? "bg-brand-gold text-brand-emeraldDeep" : "border border-brand-gold/30 text-brand-gold")}
                      >
                        {activeChoice ? t(locale, "audio.library.active-for-kind") : t(locale, "audio.library.use-this-audio")}
                      </button>
                      {asset.sourceUrl && (
                        <a href={asset.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-brand-gold hover:text-brand-goldSoft">
                          {t(locale, "audio.library.source")} <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  </article>
                );
              })}
              {!items.length && <div className="rounded-2xl border border-dashed border-brand-cream/15 p-5 text-sm text-brand-cream/45 md:col-span-2">{t(locale, "audio.library.empty")}</div>}
            </div>
          </section>
        );
      })}
      <p className="inline-flex items-center gap-2 rounded-2xl border border-brand-cream/10 bg-white/[0.02] px-4 py-3 text-xs leading-6 text-brand-cream/55">
        <Headphones className="h-4 w-4" />
        {t(locale, "audio.library.storage-note")}
      </p>
    </div>
  );
}
