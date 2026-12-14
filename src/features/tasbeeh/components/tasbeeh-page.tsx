'use client';

import { useEffect, useState, useCallback } from 'react';
import {
  isTasbeehItemArray,
  isTasbeehTabLoaded,
  shouldPersistTasbeehItems,
} from '@/features/tasbeeh/services/tasbeeh-storage';
import { ExternalLink, Headphones } from 'lucide-react';
import { useLanguage } from '@/components/layout/language-provider';
import { t } from '@/lib/i18n/messages';
import { Container } from '@/components/ui/container';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { getAudioChoice, getAudioSettingsFromStorage, loadAudioSettings, type AudioChoice } from '@/lib/audio/config';
import {
  DEFAULT_TASBEEH_ITEMS,
  MORNING_ADHKAR,
  EVENING_ADHKAR,
  TasbeehItem,
  incrementTasbeeh,
  resetTasbeeh,
  getProgress,
  isTargetReached,
  calculateTotalCount,
} from '@/features/tasbeeh/services/tasbeeh';

type TabType = 'default' | 'morning' | 'evening';

function DhikrAudioCard() {
  const { locale } = useLanguage();
  const [choice, setChoice] = useState<AudioChoice | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      await loadAudioSettings();
      if (active) setChoice(getAudioChoice(getAudioSettingsFromStorage().dhikr, "dhikr"));
    };
    void load();
    const handleChange = () => setChoice(getAudioChoice(getAudioSettingsFromStorage().dhikr, "dhikr"));
    window.addEventListener('zikr:audio-settings-changed', handleChange);
    return () => {
      active = false;
      window.removeEventListener('zikr:audio-settings-changed', handleChange);
    };
  }, []);

  if (!choice) return null;

  return (
    <Card className="border-brand-gold/25 bg-brand-gold/5 p-5" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 rounded-xl border border-brand-gold/25 bg-brand-gold/10 p-2 text-brand-gold">
            <Headphones className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-bold tracking-[0.16em] text-brand-gold/75">{t(locale, "tasbeeh.page.dhikr-audio")}</p>
            <h2 className="mt-1 text-lg font-bold text-brand-gold">{choice.label}</h2>
            <p className="mt-1 text-sm leading-6 text-brand-cream/65">{t(locale, "tasbeeh.page.dhikr-audio-note")}</p>
          </div>
        </div>
        {choice.sourceUrl && (
          <a href={choice.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-brand-gold hover:text-brand-goldSoft">
            {t(locale, "tasbeeh.page.source")} <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>
      {choice.webUrl ? (
        <audio className="mt-4 h-10 w-full" controls preload="metadata" src={choice.webUrl} aria-label={t(locale, "tasbeeh.page.play") + choice.label} />
      ) : (
        /* The fallback choice carries an empty source, and an <audio> with no src still
           draws a 40px band with nothing in it: on /tasbeeh that was the empty block a
           reader saw under the dhikr counter. Say what is missing instead. */
        <p className="mt-4 rounded-xl border border-brand-gold/15 bg-black/10 px-4 py-3 text-sm text-brand-cream/70">
          {t(locale, "tasbeeh.page.no-recording")}
        </p>
      )}
      {choice.license && <p className="mt-2 text-[11px] text-brand-cream/45">{t(locale, "tasbeeh.page.source-licence")} {choice.license}</p>}
    </Card>
  );
}

export function TasbeehPage() {
  const { locale } = useLanguage();
  const [tab, setTab] = useState<TabType>('default');
  const [items, setItems] = useState<TasbeehItem[]>(DEFAULT_TASBEEH_ITEMS);
  const [loadedTab, setLoadedTab] = useState<TabType | null>(null);
  const [persistenceAllowed, setPersistenceAllowed] = useState(true);
  const [totalCount, setTotalCount] = useState(0);
  const tabLoaded = isTasbeehTabLoaded(tab, loadedTab);

  const resetToDefaults = useCallback(() => {
    switch (tab) {
      case 'morning':
        setItems(MORNING_ADHKAR);
        break;
      case 'evening':
        setItems(EVENING_ADHKAR);
        break;
      default:
        setItems(DEFAULT_TASBEEH_ITEMS);
    }
  }, [tab]);

  // Load and validate the selected tab before allowing persistence.
  // Malformed saved data remains untouched until the user explicitly changes a counter.
  useEffect(() => {
    let allowPersistence = true;
    try {
      const saved = localStorage.getItem(`tasbeeh_${tab}`);
      if (saved !== null) {
        const parsed: unknown = JSON.parse(saved);
        if (isTasbeehItemArray(parsed)) {
          setItems(parsed);
        } else {
          resetToDefaults();
          allowPersistence = false;
        }
      } else {
        resetToDefaults();
      }
    } catch {
      resetToDefaults();
      allowPersistence = false;
    } finally {
      setPersistenceAllowed(allowPersistence);
      setLoadedTab(tab);
    }
  }, [tab, resetToDefaults]);

  // Never persist the previous tab's items while the newly selected tab is loading.
  useEffect(() => {
    if (!tabLoaded) return;
    if (shouldPersistTasbeehItems(tab, loadedTab, persistenceAllowed)) {
      try {
        localStorage.setItem(`tasbeeh_${tab}`, JSON.stringify(items));
      } catch {
        // Keep the counter usable when browser storage is unavailable.
      }
    }
    setTotalCount(calculateTotalCount(items));
  }, [items, tab, loadedTab, persistenceAllowed, tabLoaded]);

  const handleIncrement = (index: number) => {
    if (!tabLoaded) return;
    setPersistenceAllowed(true);
    const newItems = [...items];
    newItems[index] = incrementTasbeeh(newItems[index]);
    setItems(newItems);
  };

  const handleReset = (index: number) => {
    if (!tabLoaded) return;
    setPersistenceAllowed(true);
    const newItems = [...items];
    newItems[index] = resetTasbeeh(newItems[index]);
    setItems(newItems);
  };

  const handleResetAll = () => {
    if (!tabLoaded) return;
    setPersistenceAllowed(true);
    setItems(items.map(resetTasbeeh));
  };

  return (
    <Container className="py-12 space-y-12">
      <div className="text-center space-y-4">
        <h1 className="text-4xl font-bold text-brand-gold">{t(locale, "tasbeeh.page.title")}</h1>
        <p className="text-brand-cream/70 max-w-2xl mx-auto">
          {t(locale, "tasbeeh.page.subtitle")}
        </p>
      </div>

      {/* Tab Navigation */}
      <div className="flex gap-3 justify-center flex-wrap">
        <Button
          variant={tab === 'default' ? 'primary' : 'outline'}
          onClick={() => setTab('default')}
        >
          {t(locale, "tasbeeh.page.tab-default")}
        </Button>
        <Button
          variant={tab === 'morning' ? 'primary' : 'outline'}
          onClick={() => setTab('morning')}
        >
          {t(locale, "tasbeeh.page.tab-morning")}
        </Button>
        <Button
          variant={tab === 'evening' ? 'primary' : 'outline'}
          onClick={() => setTab('evening')}
        >
          {t(locale, "tasbeeh.page.tab-evening")}
        </Button>
      </div>

      <DhikrAudioCard />

      {/* Total Count */}
      <Card className="p-6 bg-brand-gold/10 border-brand-gold/30 text-center space-y-2">
        <p className="text-brand-cream/70">{t(locale, "tasbeeh.page.total")}</p>
        <p className="text-5xl font-bold text-brand-gold">{totalCount}</p>
      </Card>

      {/* Tasbeeh Items */}
      <div className="space-y-4">
        {items.map((item, index) => (
          <Card
            key={item.id}
            className={`p-6 space-y-4 transition-all ${
              isTargetReached(item)
                ? 'border-green-500/50 bg-green-500/10'
                : 'border-brand-gold/30 bg-black/30'
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 space-y-2">
                <div className="flex items-center gap-2">
                  <div>
                    <h3 className="text-lg font-bold text-brand-gold">{item.nameAr}</h3>
                    <p className="text-sm text-brand-cream/60">{item.name}</p>
                  </div>
                </div>
                <p className="text-brand-cream/80 text-sm">{item.textAr}</p>
              </div>

              {/* Counter Display */}
              <div className="text-right space-y-2">
                <div className="text-3xl font-bold text-brand-gold text-center">
                  {item.count}
                  {item.targetCount && <span className="text-lg text-brand-cream/60">/{item.targetCount}</span>}
                </div>
                {item.targetCount && (
                  <div className="w-24 h-2 bg-black/50 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-brand-gold transition-all"
                      style={{ width: `${getProgress(item)}%` }}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex gap-2">
              <Button
                onClick={() => handleIncrement(index)}
                disabled={!tabLoaded}
                variant="primary"
                className="flex-1"
              >
                +1
              </Button>
              <Button
                onClick={() => handleReset(index)}
                disabled={!tabLoaded}
                variant="outline"
                className="flex-1"
              >
                {t(locale, "tasbeeh.page.reset")}
              </Button>
            </div>

            {/* Completion Message */}
            {isTargetReached(item) && (
              <div className="p-3 bg-green-500/20 border border-green-500/50 rounded-lg text-center text-green-400 font-bold">
                {t(locale, "tasbeeh.page.completed")}
              </div>
            )}
          </Card>
        ))}
      </div>

      {/* Reset All Button */}
      <Button
        onClick={handleResetAll}
        disabled={!tabLoaded}
        variant="outline"
        className="w-full"
      >
        {t(locale, "tasbeeh.page.reset-all")}
      </Button>

      {/* Information */}
      <Card className="p-8 space-y-6 bg-black/30 border-brand-gold/30">
        <h2 className="text-2xl font-bold text-brand-gold">{t(locale, "tasbeeh.page.virtues")}</h2>
        <div className="space-y-4 text-brand-cream/80">
          <div>
            <h3 className="font-bold text-brand-gold mb-2">سبحان الله (33 مرة)</h3>
            <p>
              عن أبي هريرة رضي الله عنه قال: قال رسول الله صلى الله عليه وسلم:
              "من قال سبحان الله وبحمده مائة مرة في اليوم حطت خطاياه وإن كانت مثل زبد البحر"
            </p>
          </div>
          <div>
            <h3 className="font-bold text-brand-gold mb-2">الحمد لله (33 مرة)</h3>
            <p>
              عن أبي هريرة رضي الله عنه: "من قال الحمد لله رب العالمين مائة مرة قبل أن يقوم من مقامه ذلك غفرت له ذنوبه وإن كانت مثل زبد البحر"
            </p>
          </div>
          <div>
            <h3 className="font-bold text-brand-gold mb-2">الله أكبر (33 مرة)</h3>
            <p>
              قال رسول الله صلى الله عليه وسلم: "من قال الله أكبر كبيرا والحمد لله كثيرا وسبحان الله بكرة وأصيلا ثلاثا وثلاثين مرة دبر كل صلاة أتمت تسعة وتسعون ومائة تكبيرة وتسعة وتسعون ومائة تحميدة وتسعة وتسعون ومائة تسبيحة"
            </p>
          </div>
        </div>
      </Card>

      {/* Tips */}
      <Card className="p-6 bg-brand-gold/10 border-brand-gold/30 space-y-3">
        <h3 className="text-lg font-bold text-brand-gold">{t(locale, "tasbeeh.page.tips")}</h3>
        <ul className="space-y-2 text-brand-cream/80 text-sm">
          <li>• {t(locale, "tasbeeh.page.tip-1")}</li>
          <li>• {t(locale, "tasbeeh.page.tip-2")}</li>
          <li>• {t(locale, "tasbeeh.page.tip-3")}</li>
          <li>• {t(locale, "tasbeeh.page.tip-4")}</li>
        </ul>
      </Card>
    </Container>
  );
}
