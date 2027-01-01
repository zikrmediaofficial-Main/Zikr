"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AUDIO_CHOICES } from "@/lib/audio/config";
import { isAudioUnlocked, playAzanClip, unlockAudioContext } from "@/lib/audio/spiritual-tones";
import { GOVERNORATES, findGovernorate, findGovernorateByCity } from "@/features/prayer/data/governorates";
import {
  ASR_MADHABS,
  CALCULATION_METHODS,
  HIGH_LATITUDE_METHODS,
  KIDS_AGE_BANDS,
  KIDS_BREAK_OPTIONS,
  LEAD_MINUTE_OPTIONS,
  MIDNIGHT_METHODS,
  PRAYER_IDS,
  PRAYER_LABELS_AR,
  REMINDER_INTERVALS,
  ZAKAT_REMIND_DAYS,
  type PrayerId,
  type SettingsDocument,
} from "@/features/settings/services/settings-document";
import { mirrorSettingsToDevice } from "@/features/settings/services/device-mirror";
import {
  clearQuranAudioDownloads,
  getQuranAudioUsage,
} from "@/features/quran/services/offline-audio";
import { hydrateOfflineContent } from "@/lib/offline-pack";
import { logoutAction } from "@/app/(ar)/auth/actions";
import { LocaleLink as Link } from "@/components/layout/locale-link";

type SectionId =
  | "account"
  | "location"
  | "prayer"
  | "reminders"
  | "quran"
  | "zakat"
  | "kids"
  | "audio"
  | "companion";

type Reciter = { code: string; nameAr: string };

type Props = {
  initial: SettingsDocument;
  userId: string;
  /** Optional preloaded catalogue for callers such as /profile; /settings loads it client-side. */
  reciters?: Reciter[];
};

const INTERVAL_LABELS: Record<number, string> = {
  0: "معطّل",
  15: "كل ١٥ دقيقة",
  30: "كل ٣٠ دقيقة",
  60: "كل ساعة",
  120: "كل ساعتين",
};

const LEAD_LABELS: Record<number, string> = {
  0: "في وقت الصلاة",
  5: "قبلها ٥ دقائق",
  10: "قبلها ١٠ دقائق",
  15: "قبلها ١٥ دقيقة",
  20: "قبلها ٢٠ دقيقة",
  30: "قبلها ٣٠ دقيقة",
};

function ar(value: number): string {
  return value.toLocaleString("ar-EG");
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-sm text-brand-cream/80">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-8 w-14 shrink-0 touch-manipulation items-center rounded-full border-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold ${
          checked ? "border-brand-gold bg-brand-gold/25" : "border-brand-cream/25 bg-transparent"
        }`}
      >
        <span
          className={`inline-block h-5 w-5 rounded-full bg-brand-gold transition-transform ${
            checked ? "translate-x-1" : "translate-x-7"
          }`}
        />
      </button>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-2">
      <span className="block text-sm text-brand-cream/70">{label}</span>
      {children}
    </label>
  );
}

const inputClass =
  "w-full min-h-11 rounded-xl border border-brand-gold/20 bg-white/70 p-3 text-brand-cream focus:border-brand-gold focus:outline-none";

function Section({
  title,
  description,
  children,
  onSave,
  saving,
  status,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
  onSave: () => void;
  saving: boolean;
  status: string | null;
}) {
  return (
    <Card className="space-y-5">
      <div className="space-y-1 border-b border-brand-gold/15 pb-4">
        <h2 className="text-xl font-bold text-brand-gold">{title}</h2>
        <p className="text-sm leading-7 text-brand-cream/60">{description}</p>
      </div>
      <div className="space-y-4">{children}</div>
      <div className="flex flex-wrap items-center gap-3 border-t border-brand-gold/10 pt-4">
        <Button type="button" onClick={onSave} disabled={saving}>
          {saving ? "جاري الحفظ..." : "حفظ هذا القسم"}
        </Button>
        {status && (
          <p role="status" className="text-sm text-brand-cream/60">
            {status}
          </p>
        )}
      </div>
    </Card>
  );
}

export function SettingsHub({ initial, userId, reciters: initialReciters }: Props) {
  const [reciters, setReciters] = useState<Reciter[]>(() => initialReciters ?? []);
  const [doc, setDoc] = useState<SettingsDocument>(initial);
  const [saving, setSaving] = useState<SectionId | null>(null);
  const [statuses, setStatuses] = useState<Partial<Record<SectionId, string>>>({});
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [downloads, setDownloads] = useState({ count: 0, bytes: 0 });
  const [offlineStatus, setOfflineStatus] = useState<string | null>(null);
  const [refreshingOffline, setRefreshingOffline] = useState(false);

  const prayerSounds = useMemo(
    () => AUDIO_CHOICES.filter((choice) => choice.slot === "prayer"),
    [],
  );

  useEffect(() => {
    setAudioUnlocked(isAudioUnlocked());
    void getQuranAudioUsage().then((usage) => setDownloads({ count: usage.count, bytes: usage.bytes }));

    // Other callers may already have the public catalogue. Keep that behaviour and only fetch
    // the static asset on routes, such as /settings, that do not preload it.
    if (initialReciters?.length) return;

    // This catalogue is a public static asset. Loading it in the browser keeps the 35 KB list
    // and the quran-server module graph out of the Worker request that renders /settings.
    let cancelled = false;
    void fetch("/offline-content/v1/quran_reciters.json", { cache: "force-cache" })
      .then(async (response) => (response.ok ? response.json() as Promise<unknown> : []))
      .then((rows) => {
        if (cancelled || !Array.isArray(rows)) return;
        const next = rows.flatMap((row): Reciter[] => {
          if (!row || typeof row !== "object") return [];
          const value = row as Record<string, unknown>;
          return typeof value.code === "string" && typeof value.name_ar === "string"
            ? [{ code: value.code, nameAr: value.name_ar }]
            : [];
        });
        setReciters(next);
      })
      .catch((error) => {
        console.warn("[settings] Could not load the static Quran reciter catalogue:", error);
      });

    return () => {
      cancelled = true;
    };
  }, [initialReciters?.length]);

  const patch = useCallback((updater: (current: SettingsDocument) => SettingsDocument) => {
    setDoc((current) => updater(current));
  }, []);

  const save = useCallback(
    async (section: SectionId, value: unknown) => {
      setSaving(section);
      setStatuses((current) => ({ ...current, [section]: "" }));
      try {
        const response = await fetch("/api/user/settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ section, value }),
        });
        const payload = (await response.json().catch(() => null)) as
          | { settings?: SettingsDocument; error?: string }
          | null;
        if (!response.ok || !payload?.settings) {
          throw new Error(payload?.error || "تعذر حفظ الإعداد في حسابك.");
        }
        setDoc(payload.settings);
        mirrorSettingsToDevice(payload.settings, userId);
        setStatuses((current) => ({
          ...current,
          [section]: "تم الحفظ في حسابك، وهتظهر على أي جهاز تدخل منه.",
        }));
      } catch (error) {
        setStatuses((current) => ({
          ...current,
          [section]: error instanceof Error ? error.message : "تعذر حفظ الإعداد.",
        }));
      } finally {
        setSaving(null);
      }
    },
    [userId],
  );

  const governorateId =
    doc.location?.governorate ?? findGovernorateByCity(doc.location?.city)?.id ?? "";

  return (
    <div className="space-y-6" dir="rtl">
      <div className="space-y-2">
        <h2 className="text-2xl font-bold text-brand-gold">الإعدادات</h2>
        <p className="leading-8 text-brand-cream/70">
          كل إعداد في مكان واحد، وكل حفظ بيتم في حسابك مش على المتصفح. افتح من أي جهاز
          هتلاقي نفس الإعدادات زي ما سيبتها.
        </p>
      </div>

      <Section
        title="الحساب واللغة"
        description="الاسم والنبذة ولغة الواجهة والمنطقة الزمنية. اللغة هنا هي نفسها اللي في زر الترجمة فوق، وبنحفظها في حسابك."
        saving={saving === "account"}
        status={statuses.account ?? null}
        onSave={() => void save("account", doc.account)}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="الاسم المعروض">
            <input
              className={inputClass}
              value={doc.account.displayName}
              maxLength={80}
              onChange={(event) =>
                patch((current) => ({
                  ...current,
                  account: { ...current.account, displayName: event.target.value },
                }))
              }
            />
          </Field>
          <Field label="لغة الواجهة">
            <select
              className={inputClass}
              value={doc.account.locale}
              onChange={(event) =>
                patch((current) => ({
                  ...current,
                  account: { ...current.account, locale: event.target.value === "en" ? "en" : "ar" },
                }))
              }
            >
              <option value="ar">العربية</option>
              <option value="en">English</option>
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="نبذة قصيرة">
              <textarea
                className={`${inputClass} leading-7`}
                rows={3}
                maxLength={500}
                value={doc.account.bio}
                onChange={(event) =>
                  patch((current) => ({
                    ...current,
                    account: { ...current.account, bio: event.target.value },
                  }))
                }
              />
            </Field>
          </div>
          <Field label="المنطقة الزمنية">
            <input
              className={inputClass}
              dir="ltr"
              value={doc.account.timezone}
              onChange={(event) =>
                patch((current) => ({
                  ...current,
                  account: { ...current.account, timezone: event.target.value },
                }))
              }
            />
          </Field>
        </div>
      </Section>

      <Section
        title="المكان ومواقيت الصلاة"
        description="اختر محافظتك، والمواقيت بتتحسب على مركز المحافظة. اللي بتختاره هنا هو نفس المكان اللي بيستخدمه الأذان والقبلة، مش مكان تاني."
        saving={saving === "location"}
        status={statuses.location ?? null}
        onSave={() =>
          void save("location", {
            governorate: governorateId || null,
            city: findGovernorate(governorateId)?.nameAr ?? doc.location?.city ?? "",
            country: "مصر",
            latitude: findGovernorate(governorateId)?.latitude ?? doc.location?.latitude ?? 0,
            longitude: findGovernorate(governorateId)?.longitude ?? doc.location?.longitude ?? 0,
            timezone: "Africa/Cairo",
          })
        }
      >
        <Field label="المحافظة">
          <select
            className={inputClass}
            value={governorateId}
            onChange={(event) => {
              const governorate = findGovernorate(event.target.value);
              if (!governorate) return;
              patch((current) => ({
                ...current,
                location: {
                  governorate: governorate.id,
                  city: governorate.nameAr,
                  country: "مصر",
                  latitude: governorate.latitude,
                  longitude: governorate.longitude,
                  timezone: "Africa/Cairo",
                },
              }));
            }}
          >
            <option value="">اختر محافظة</option>
            {GOVERNORATES.map((governorate) => (
              <option key={governorate.id} value={governorate.id}>
                {governorate.nameAr}
              </option>
            ))}
          </select>
        </Field>
        <p className="text-xs leading-6 text-brand-cream/55">
          {doc.location
            ? `المكان المحفوظ الآن: ${doc.location.city} · ${doc.location.latitude.toFixed(4)}, ${doc.location.longitude.toFixed(4)} · ${doc.location.timezone}`
            : "مفيش مكان محفوظ على حسابك بعد. اختار محافظة، أو استخدم موقعك الحالي من صفحة المواقيت."}
          {" "}
          <Link href="/prayer-times" className="text-brand-gold underline underline-offset-4">
            موقعي الحالي
          </Link>
        </p>
      </Section>

      <Section
        title="طريقة الحساب والأذان"
        description="طريقة الحساب ومذهب العصر بيغيّروا المواقيت نفسها. الافتراضي أم القرى، والهيئة المصرية أقرب لمعظم المساجد في مصر."
        saving={saving === "prayer"}
        status={statuses.prayer ?? null}
        onSave={() => void save("prayer", doc.prayer)}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="طريقة حساب المواقيت">
            <select
              className={inputClass}
              value={doc.prayer.method}
              onChange={(event) =>
                patch((current) => ({
                  ...current,
                  prayer: { ...current.prayer, method: event.target.value as SettingsDocument["prayer"]["method"] },
                }))
              }
            >
              {CALCULATION_METHODS.map((method) => (
                <option key={method.key} value={method.key}>
                  {method.labelAr}
                </option>
              ))}
            </select>
          </Field>
          <Field label="مذهب العصر">
            <select
              className={inputClass}
              value={doc.prayer.asr}
              onChange={(event) =>
                patch((current) => ({
                  ...current,
                  prayer: { ...current.prayer, asr: event.target.value as SettingsDocument["prayer"]["asr"] },
                }))
              }
            >
              {ASR_MADHABS.map((madhab) => (
                <option key={madhab.key} value={madhab.key}>
                  {madhab.labelAr}
                </option>
              ))}
            </select>
          </Field>
          <Field label="خطوط العرض العالية">
            <select
              className={inputClass}
              value={doc.prayer.highLatitude}
              onChange={(event) =>
                patch((current) => ({
                  ...current,
                  prayer: {
                    ...current.prayer,
                    highLatitude: event.target.value as SettingsDocument["prayer"]["highLatitude"],
                  },
                }))
              }
            >
              {HIGH_LATITUDE_METHODS.map((method) => (
                <option key={method.key} value={method.key}>
                  {method.labelAr}
                </option>
              ))}
            </select>
          </Field>
          <Field label="منتصف الليل">
            <select
              className={inputClass}
              value={doc.prayer.midnight}
              onChange={(event) =>
                patch((current) => ({
                  ...current,
                  prayer: {
                    ...current.prayer,
                    midnight: event.target.value as SettingsDocument["prayer"]["midnight"],
                  },
                }))
              }
            >
              {MIDNIGHT_METHODS.map((method) => (
                <option key={method.key} value={method.key}>
                  {method.labelAr}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="rounded-2xl border border-brand-gold/15 bg-white/50 p-4">
          <Toggle
            label="الأذان صوتًا"
            checked={doc.prayer.adhanEnabled}
            onChange={(value) =>
              patch((current) => ({ ...current, prayer: { ...current.prayer, adhanEnabled: value } }))
            }
          />
        </div>

        <Field label={`مستوى صوت الأذان: ${ar(doc.prayer.adhanVolume)}٪`}>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={doc.prayer.adhanVolume}
            onChange={(event) =>
              patch((current) => ({
                ...current,
                prayer: { ...current.prayer, adhanVolume: Number(event.target.value) },
              }))
            }
            className="w-full accent-brand-gold"
          />
        </Field>

        <div className="space-y-3">
          <p className="text-xs font-semibold tracking-[0.16em] text-brand-gold/70">لكل صلاة</p>
          {PRAYER_IDS.map((id: PrayerId) => (
            <div key={id} className="space-y-3 rounded-2xl border border-brand-gold/15 bg-white/50 p-4">
              <Toggle
                label={PRAYER_LABELS_AR[id]}
                checked={doc.prayer.prayers[id].enabled}
                onChange={(value) =>
                  patch((current) => ({
                    ...current,
                    prayer: {
                      ...current.prayer,
                      prayers: {
                        ...current.prayer.prayers,
                        [id]: { ...current.prayer.prayers[id], enabled: value },
                      },
                    },
                  }))
                }
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="وقت التنبيه">
                  <select
                    className={inputClass}
                    value={doc.prayer.prayers[id].leadMinutes}
                    onChange={(event) =>
                      patch((current) => ({
                        ...current,
                        prayer: {
                          ...current.prayer,
                          prayers: {
                            ...current.prayer.prayers,
                            [id]: { ...current.prayer.prayers[id], leadMinutes: Number(event.target.value) },
                          },
                        },
                      }))
                    }
                  >
                    {LEAD_MINUTE_OPTIONS.map((minutes) => (
                      <option key={minutes} value={minutes}>
                        {LEAD_LABELS[minutes]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="نغمة الأذان">
                  <select
                    className={inputClass}
                    value={doc.prayer.prayers[id].sound}
                    onChange={(event) =>
                      patch((current) => ({
                        ...current,
                        prayer: {
                          ...current.prayer,
                          prayers: {
                            ...current.prayer.prayers,
                            [id]: { ...current.prayer.prayers[id], sound: event.target.value },
                          },
                        },
                      }))
                    }
                  >
                    <option value="">الأذان الافتراضي</option>
                    {prayerSounds.map((choice) => (
                      <option key={choice.key} value={choice.key}>
                        {choice.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              unlockAudioContext();
              setAudioUnlocked(isAudioUnlocked());
            }}
          >
            {audioUnlocked ? "الصوت مفعّل" : "تفعيل الصوت على هذا الجهاز"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              unlockAudioContext();
              playAzanClip();
            }}
          >
            اختبار الأذان
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() =>
              window.dispatchEvent(
                new CustomEvent("zikr:show-notification-banner", { detail: { force: true } }),
              )
            }
          >
            إعداد الإشعارات والتنبيهات
          </Button>
        </div>
      </Section>

      <Section
        title="التذكيرات وأوقات الهدوء"
        description="الذكر والصلاة على النبي وتذكير الورد، ووقت هدوء واحد بيوقف كل الأصوات دي في نفس الساعة."
        saving={saving === "reminders"}
        status={statuses.reminders ?? null}
        onSave={() => void save("reminders", doc.reminders)}
      >
        <div className="space-y-3 rounded-2xl border border-brand-gold/15 bg-white/50 p-4">
          <Toggle
            label="تذكير الذكر"
            checked={doc.reminders.dhikr.enabled}
            onChange={(value) =>
              patch((current) => ({
                ...current,
                reminders: { ...current.reminders, dhikr: { ...current.reminders.dhikr, enabled: value } },
              }))
            }
          />
          <Field label="كل قد إيه">
            <select
              className={inputClass}
              value={doc.reminders.dhikr.intervalMinutes}
              onChange={(event) =>
                patch((current) => ({
                  ...current,
                  reminders: {
                    ...current.reminders,
                    dhikr: { ...current.reminders.dhikr, intervalMinutes: Number(event.target.value) },
                  },
                }))
              }
            >
              {REMINDER_INTERVALS.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {INTERVAL_LABELS[minutes]}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="space-y-3 rounded-2xl border border-brand-gold/15 bg-white/50 p-4">
          <Toggle
            label="الصلاة على النبي ﷺ"
            checked={doc.reminders.salawat.enabled}
            onChange={(value) =>
              patch((current) => ({
                ...current,
                reminders: {
                  ...current.reminders,
                  salawat: { ...current.reminders.salawat, enabled: value },
                },
              }))
            }
          />
          <Field label="كل قد إيه">
            <select
              className={inputClass}
              value={doc.reminders.salawat.intervalMinutes}
              onChange={(event) =>
                patch((current) => ({
                  ...current,
                  reminders: {
                    ...current.reminders,
                    salawat: { ...current.reminders.salawat, intervalMinutes: Number(event.target.value) },
                  },
                }))
              }
            >
              {REMINDER_INTERVALS.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {INTERVAL_LABELS[minutes]}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="space-y-3 rounded-2xl border border-brand-gold/15 bg-white/50 p-4">
          <Toggle
            label="تذكير الورد اليومي"
            checked={doc.reminders.quran.enabled}
            onChange={(value) =>
              patch((current) => ({
                ...current,
                reminders: { ...current.reminders, quran: { ...current.reminders.quran, enabled: value } },
              }))
            }
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="وقت التذكير">
              <input
                type="time"
                dir="ltr"
                className={inputClass}
                value={doc.reminders.quran.time}
                onChange={(event) =>
                  patch((current) => ({
                    ...current,
                    reminders: { ...current.reminders, quran: { ...current.reminders.quran, time: event.target.value } },
                  }))
                }
              />
            </Field>
            <Field label="نص التذكير">
              <input
                className={inputClass}
                maxLength={240}
                value={doc.reminders.quran.message}
                onChange={(event) =>
                  patch((current) => ({
                    ...current,
                    reminders: {
                      ...current.reminders,
                      quran: { ...current.reminders.quran, message: event.target.value },
                    },
                  }))
                }
              />
            </Field>
          </div>
        </div>

        <div className="space-y-3 rounded-2xl border border-brand-gold/15 bg-white/50 p-4">
          <Toggle
            label="أوقات الهدوء"
            checked={doc.reminders.quietHours.enabled}
            onChange={(value) =>
              patch((current) => ({
                ...current,
                reminders: { ...current.reminders, quietHours: { ...current.reminders.quietHours, enabled: value } },
              }))
            }
          />
          {doc.reminders.quietHours.enabled && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="من">
                <input
                  type="time"
                  dir="ltr"
                  className={inputClass}
                  value={doc.reminders.quietHours.from}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      reminders: {
                        ...current.reminders,
                        quietHours: { ...current.reminders.quietHours, from: event.target.value },
                      },
                    }))
                  }
                />
              </Field>
              <Field label="إلى">
                <input
                  type="time"
                  dir="ltr"
                  className={inputClass}
                  value={doc.reminders.quietHours.to}
                  onChange={(event) =>
                    patch((current) => ({
                      ...current,
                      reminders: {
                        ...current.reminders,
                        quietHours: { ...current.reminders.quietHours, to: event.target.value },
                      },
                    }))
                  }
                />
              </Field>
            </div>
          )}
          <p className="text-xs leading-6 text-brand-cream/55">
            المنطقة الزمنية للتذكيرات: {doc.reminders.timezone} — بتتحدّث لوحدها من جهازك.
          </p>
        </div>
      </Section>

      <Section
        title="القرآن والورد والقراءة"
        description="هدف الورد والقارئ المفضل وحجم خط المصحف والورقة الليلية. الهدف هنا هو نفسه اللي بيظهر في صفحة الورد وفي ملفك."
        saving={saving === "quran"}
        status={statuses.quran ?? null}
        onSave={() => void save("quran", doc.quran)}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="هدف الورد اليومي (آيات)">
            <input
              type="number"
              min={1}
              max={6236}
              className={inputClass}
              value={doc.quran.dailyTarget}
              onChange={(event) =>
                patch((current) => ({
                  ...current,
                  quran: { ...current.quran, dailyTarget: Number(event.target.value) },
                }))
              }
            />
          </Field>
          <Field label="القارئ المفضل">
            <select
              className={inputClass}
              value={doc.quran.reciter ?? ""}
              onChange={(event) =>
                patch((current) => ({
                  ...current,
                  quran: { ...current.quran, reciter: event.target.value || null },
                }))
              }
            >
              <option value="">اختيار تلقائي</option>
              {reciters.map((reciter) => (
                <option key={reciter.code} value={reciter.code}>
                  {reciter.nameAr}
                </option>
              ))}
            </select>
          </Field>
          <Field label={`حجم خط المصحف: ${Math.round(doc.quran.readerScale * 100)}٪`}>
            <input
              type="range"
              min={0.85}
              max={1.5}
              step={0.05}
              value={doc.quran.readerScale}
              onChange={(event) =>
                patch((current) => ({
                  ...current,
                  quran: { ...current.quran, readerScale: Number(event.target.value) },
                }))
              }
              className="w-full accent-brand-gold"
            />
          </Field>
          <div className="rounded-2xl border border-brand-gold/15 bg-white/50 p-4">
            <Toggle
              label="الورقة الليلية في المصحف"
              checked={doc.quran.night}
              onChange={(value) =>
                patch((current) => ({ ...current, quran: { ...current.quran, night: value } }))
              }
            />
          </div>
        </div>
      </Section>

      <Section
        title="الزكاة"
        description="موعد الحول والتذكير السنوي. بيتحفظ في حسابك ويرجع معاك على أي جهاز."
        saving={saving === "zakat"}
        status={statuses.zakat ?? null}
        onSave={() => void save("zakat", doc.zakat)}
      >
        <Toggle
          label="تذكير الزكاة السنوي"
          checked={doc.zakat.enabled}
          onChange={(value) =>
            patch((current) => ({ ...current, zakat: { ...current.zakat, enabled: value } }))
          }
        />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="التقويم">
            <select
              className={inputClass}
              value={doc.zakat.calendar}
              onChange={(event) =>
                patch((current) => ({
                  ...current,
                  zakat: { ...current.zakat, calendar: event.target.value === "gregorian" ? "gregorian" : "hijri" },
                }))
              }
            >
              <option value="hijri">هجري</option>
              <option value="gregorian">ميلادي</option>
            </select>
          </Field>
          <Field label="تاريخ إخراج الزكاة">
            <input
              type="date"
              dir="ltr"
              className={inputClass}
              value={doc.zakat.dueDate}
              onChange={(event) =>
                patch((current) => ({ ...current, zakat: { ...current.zakat, dueDate: event.target.value } }))
              }
            />
          </Field>
          <Field label="التنبيه قبل الموعد">
            <select
              className={inputClass}
              value={doc.zakat.remindDaysBefore}
              onChange={(event) =>
                patch((current) => ({
                  ...current,
                  zakat: { ...current.zakat, remindDaysBefore: Number(event.target.value) },
                }))
              }
            >
              {ZAKAT_REMIND_DAYS.map((days) => (
                <option key={days} value={days}>
                  {ar(days)} يوم
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Section>

      <Section
        title="الأطفال والأسرة"
        description="الفئة العمرية والوقت اليومي والاستراحة، والتحكم في المحتوى اللي الطفل بيشوفه."
        saving={saving === "kids"}
        status={statuses.kids ?? null}
        onSave={() => void save("kids", doc.kids)}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="الفئة العمرية">
            <select
              className={inputClass}
              value={doc.kids.ageBand}
              onChange={(event) =>
                patch((current) => ({ ...current, kids: { ...current.kids, ageBand: event.target.value } }))
              }
            >
              {KIDS_AGE_BANDS.map((band) => (
                <option key={band} value={band}>
                  {band.replace("-", "–")} سنة
                </option>
              ))}
            </select>
          </Field>
          <Field label={`الوقت اليومي: ${ar(doc.kids.dailyMinutes)} دقيقة`}>
            <input
              type="range"
              min={5}
              max={45}
              step={5}
              value={doc.kids.dailyMinutes}
              onChange={(event) =>
                patch((current) => ({
                  ...current,
                  kids: { ...current.kids, dailyMinutes: Number(event.target.value) },
                }))
              }
              className="w-full accent-brand-gold"
            />
          </Field>
          <Field label="تذكير الاستراحة">
            <select
              className={inputClass}
              value={doc.kids.breakMinutes}
              onChange={(event) =>
                patch((current) => ({
                  ...current,
                  kids: { ...current.kids, breakMinutes: Number(event.target.value) },
                }))
              }
            >
              {KIDS_BREAK_OPTIONS.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {minutes === 0 ? "إيقاف التذكير" : `كل ${ar(minutes)} دقيقة`}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {(
            [
              ["games", "الألعاب التعليمية"],
              ["stories", "القصص والفيديوهات"],
              ["memorization", "الحفظ والتسميع"],
            ] as const
          ).map(([key, label]) => (
            <div key={key} className="rounded-2xl border border-brand-gold/15 bg-white/50 p-4">
              <Toggle
                label={label}
                checked={doc.kids.allowed[key]}
                onChange={(value) =>
                  patch((current) => ({
                    ...current,
                    kids: {
                      ...current.kids,
                      allowed: { ...current.kids.allowed, [key]: value },
                    },
                  }))
                }
              />
            </div>
          ))}
        </div>
      </Section>

      <Section
        title="الصوتيات"
        description="اختار الأذان والذكر والصلاة على النبي اللي تسمعهم. الاختيار ده بيغذّي التنبيهات في كل الموقع."
        saving={saving === "audio"}
        status={statuses.audio ?? null}
        onSave={() => void save("audio", doc.audio)}
      >
        <div className="grid gap-4 sm:grid-cols-3">
          {(
            [
              ["prayer", "الأذان"],
              ["dhikr", "الذكر"],
              ["salawat", "الصلاة على النبي"],
            ] as const
          ).map(([slot, label]) => (
            <Field key={slot} label={label}>
              <select
                className={inputClass}
                value={doc.audio[slot]}
                onChange={(event) =>
                  patch((current) => ({
                    ...current,
                    audio: { ...current.audio, [slot]: event.target.value },
                  }))
                }
              >
                <option value="">الافتراضي</option>
                {AUDIO_CHOICES.filter((choice) => choice.slot === slot).map((choice) => (
                  <option key={choice.key} value={choice.key}>
                    {choice.label}
                  </option>
                ))}
              </select>
            </Field>
          ))}
        </div>
      </Section>

      <Section
        title="الرفيق والقراءة الصوتية"
        description="اقرأ كل رد بصوت مع الكتابة، وده بيفضل محفوظ في حسابك."
        saving={saving === "companion"}
        status={statuses.companion ?? null}
        onSave={() => void save("companion", doc.companion)}
      >
        <Toggle
          label="اسمع واقرا: قراءة الردود بصوت"
          checked={doc.companion.listenAndRead}
          onChange={(value) =>
            patch((current) => ({ ...current, companion: { ...current.companion, listenAndRead: value } }))
          }
        />
      </Section>

      <Card className="space-y-4">
        <div className="space-y-1 border-b border-brand-gold/15 pb-4">
          <h2 className="text-xl font-bold text-brand-gold">الجهاز والبيانات</h2>
          <p className="text-sm leading-7 text-brand-cream/60">
            دي إعدادات الجهاز نفسه، مش بتتزامن، وبتتحكم فيها من هنا.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-brand-gold/15 bg-white/50 p-4">
            <p className="text-xs text-brand-cream/55">البيانات المخزّنة على الجهاز</p>
            <p className="mt-2 text-sm leading-7 text-brand-cream/70">
              الصفحات والبيانات اللي بتشتغل من غير إنترنت. تحديثها بيجيب آخر نسخة.
            </p>
            <Button
              type="button"
              variant="secondary"
              className="mt-3"
              disabled={refreshingOffline}
              onClick={() => {
                setRefreshingOffline(true);
                setOfflineStatus(null);
                void hydrateOfflineContent({ force: true })
                  .then(async (result) => {
                    if (!result) {
                      setOfflineStatus("تعذر الوصول إلى حزمة البيانات الآن.");
                    } else if (result.complete) {
                      setOfflineStatus("تم تحديث البيانات المخزنة.");
                    } else {
                      setOfflineStatus(
                        `اكتمل التحديث جزئيًا؛ تعذر تحديث: ${result.failedDatasets.join(", ")}.`,
                      );
                    }
                    if ("serviceWorker" in navigator) {
                      const registration = await navigator.serviceWorker.getRegistration();
                      if (registration?.waiting) {
                        registration.waiting.postMessage({ type: "SKIP_WAITING" });
                      }
                      await registration?.update();
                    }
                  })
                  .catch(() => setOfflineStatus("تعذر تحديث البيانات المخزنة. حاول مرة أخرى."))
                  .finally(() => setRefreshingOffline(false));
              }}
            >
              {refreshingOffline ? "جارٍ تحديث البيانات..." : "تحديث البيانات المخزنة"}
            </Button>
            {offlineStatus && (
              <p role="status" className="mt-2 text-xs text-brand-cream/60">
                {offlineStatus}
              </p>
            )}
          </div>
          <div className="rounded-2xl border border-brand-gold/15 bg-white/50 p-4">
            <p className="text-xs text-brand-cream/55">التلاوات المحفوظة على الجهاز</p>
            <p className="mt-2 text-2xl font-bold text-brand-gold">
              {ar(downloads.count)} سورة · {(downloads.bytes / 1024 / 1024).toFixed(1)} ميجا
            </p>
            <Button
              type="button"
              variant="ghost"
              className="mt-3"
              onClick={() => {
                void clearQuranAudioDownloads().then(async () => {
                  const usage = await getQuranAudioUsage();
                  setDownloads({ count: usage.count, bytes: usage.bytes });
                });
              }}
            >
              حذف التلاوات من الجهاز
            </Button>
          </div>
          <div className="rounded-2xl border border-brand-gold/15 bg-white/50 p-4">
            <p className="text-xs text-brand-cream/55">حسابك</p>
            <p className="mt-2 text-sm leading-7 text-brand-cream/70">
              الإعدادات كلها على حسابك. تقدر تنزّل بياناتك أو تحذف حسابك من صفحة الخصوصية.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="ghost" href="/privacy" size="sm">
                الخصوصية
              </Button>
              <Button variant="ghost" href="/data-deletion" size="sm">
                حذف الحساب
              </Button>
            </div>
          </div>
        </div>
        <form action={logoutAction}>
          <Button type="submit" variant="ghost">
            تسجيل الخروج
          </Button>
        </form>
      </Card>
    </div>
  );
}
