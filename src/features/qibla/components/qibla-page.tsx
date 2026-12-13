'use client';

import { useEffect, useState } from 'react';
import { Container } from '@/components/ui/container';
import { useLanguage } from '@/components/layout/language-provider';
import { t } from '@/lib/i18n/messages';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  calculateQibla,
  getDistanceToMecca,
  QIBLA_CITIES,
  qiblaCityName,
} from '@/features/qibla/services/qibla';

export function QiblaPage() {
  const { locale, dir } = useLanguage();
  const [coords, setCoords] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [permission, setPermission] = useState<'idle' | 'requesting' | 'granted' | 'denied'>('idle');
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [watchId, setWatchId] = useState<number | null>(null);
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');

  const requestLocation = () => {
    setPermission('requesting');
    setError(null);
    if (!navigator.geolocation) {
      setPermission('denied');
      setError(t(locale, "qibla.page.unsupported"));
      return;
    }
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude, label: t(locale, "qibla.page.your-location") });
        setAccuracy(Math.round(pos.coords.accuracy));
        setPermission('granted');
        setError(null);
      },
      (err) => {
        const msg =
          err.code === 1
            ? t(locale, "qibla.page.denied")
            : t(locale, "qibla.page.unavailable");
        setError(msg);
        setPermission('denied');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
    setWatchId(id);
  };

  const applyManualCoords = () => {
    const lat = parseFloat(manualLat);
    const lng = parseFloat(manualLng);
    if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setError(t(locale, "qibla.page.invalid-coords"));
      return;
    }
    setCoords({ lat, lng, label: `${lat.toFixed(4)}, ${lng.toFixed(4)}` });
    setError(null);
    setAccuracy(null);
  };

  useEffect(() => {
    return () => {
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    };
  }, [watchId]);

  useEffect(() => {
    if (!coords) return;
    const handler = (e: DeviceOrientationEvent) => {
      const h = e.alpha != null ? 360 - e.alpha : null;
      if (h != null) setHeading(h);
    };
    window.addEventListener('deviceorientation', handler, true);
    return () => window.removeEventListener('deviceorientation', handler, true);
  }, [coords]);

  const qiblaDirection = coords
    ? calculateQibla({ latitude: coords.lat, longitude: coords.lng }).direction
    : null;
  const distance = coords
    ? getDistanceToMecca({ latitude: coords.lat, longitude: coords.lng })
    : null;
  const compassRotation =
    heading != null && qiblaDirection != null ? qiblaDirection - heading : qiblaDirection;

  return (
    <Container className="space-y-8 py-10" dir={dir}>
      <section className="space-y-3">
        <h1 className="text-3xl font-bold text-brand-gold">{t(locale, "qibla.page.title")}</h1>
        <p className="max-w-3xl leading-8 arabic-muted">
          {t(locale, "qibla.page.intro")}
        </p>
      </section>

      {/* Location Controls */}
      {!coords && (
        <Card className="space-y-6">
          {/* Geolocation button */}
          <div className="flex flex-col items-center gap-3 py-4">
            <Button
              onClick={requestLocation}
              disabled={permission === 'requesting'}
            >
              {permission === 'requesting' ? t(locale, "qibla.page.locating") : t(locale, "qibla.page.use-my-location")}
            </Button>
            {error && (
              <p className="text-sm text-yellow-300 text-center max-w-sm">{error}</p>
            )}
          </div>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-brand-gold/20" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-card px-3 text-xs arabic-muted">{t(locale, "qibla.page.or-pick-a-city")}</span>
            </div>
          </div>

          {/* Quick city buttons */}
          <div className="flex flex-wrap gap-2 justify-center">
            {QIBLA_CITIES.map((city) => (
              <button
                key={city.nameAr}
                onClick={() => setCoords({ lat: city.lat, lng: city.lng, label: qiblaCityName(city, locale) })}
                className="rounded-full border border-brand-gold/30 px-3 py-1 text-sm text-brand-cream/80 hover:border-brand-gold hover:text-brand-gold transition-colors"
              >
                {qiblaCityName(city, locale)}
              </button>
            ))}
          </div>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-brand-gold/20" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-card px-3 text-xs arabic-muted">{t(locale, "qibla.page.or-enter-coordinates")}</span>
            </div>
          </div>

          {/* Manual coordinates */}
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs arabic-muted mb-1">{t(locale, "qibla.page.latitude")}</label>
                <input
                  type="number"
                  step="any"
                  value={manualLat}
                  onChange={(e) => setManualLat(e.target.value)}
                  placeholder={t(locale, "qibla.page.latitude-example")}
                  dir="ltr"
                  className="w-full rounded-lg border border-brand-gold/20 bg-black/20 p-2 text-brand-cream text-sm placeholder:text-brand-cream/30 focus:border-brand-gold focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs arabic-muted mb-1">{t(locale, "qibla.page.longitude")}</label>
                <input
                  type="number"
                  step="any"
                  value={manualLng}
                  onChange={(e) => setManualLng(e.target.value)}
                  placeholder={t(locale, "qibla.page.longitude-example")}
                  dir="ltr"
                  className="w-full rounded-lg border border-brand-gold/20 bg-black/20 p-2 text-brand-cream text-sm placeholder:text-brand-cream/30 focus:border-brand-gold focus:outline-none"
                />
              </div>
            </div>
            <Button
              onClick={applyManualCoords}
              variant="secondary"
              className="w-full"
              disabled={!manualLat || !manualLng}
            >
              {t(locale, "qibla.page.calculate")}
            </Button>
          </div>
        </Card>
      )}

      {/* Compass + Info */}
      {coords && qiblaDirection != null && (
        <div className="grid gap-6 md:grid-cols-2">
          {/* Compass */}
          <Card className="flex flex-col items-center gap-6 py-10">
            <p className="text-sm arabic-muted">{coords.label}</p>
            <div className="relative h-64 w-64">
              {/* Outer ring */}
              <div className="absolute inset-0 rounded-full border-4 border-brand-gold/30" />
              {/* Cardinal directions */}
              <span className="absolute top-1 left-1/2 -translate-x-1/2 text-xs text-brand-gold font-bold" aria-hidden="true">N</span>
              <span className="absolute bottom-1 left-1/2 -translate-x-1/2 text-xs arabic-muted" aria-hidden="true">S</span>
              <span className="absolute left-1 top-1/2 -translate-y-1/2 text-xs arabic-muted" aria-hidden="true">W</span>
              <span className="absolute right-1 top-1/2 -translate-y-1/2 text-xs arabic-muted" aria-hidden="true">E</span>
              {/* Qibla arrow */}
              <div
                className="absolute left-1/2 top-1/2 w-1 h-28 origin-bottom rounded-full transition-transform duration-300"
                style={{
                  transform: `translate(-50%, -100%) rotate(${compassRotation ?? 0}deg)`,
                  background: 'linear-gradient(to top, transparent, #d4af37)',
                }}
                aria-label={t(locale, "qibla.page.direction-aria").replace("{degrees}", String(Math.round(qiblaDirection)))}
              >
                {/* Kaaba icon at tip */}
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  className="absolute -top-5 -left-2.5 w-6 h-6 text-brand-gold"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <rect x="3" y="8" width="18" height="13" rx="1" />
                  <path d="M3 8h18l-2-5H5L3 8z" opacity="0.7" />
                  <rect x="9" y="14" width="6" height="7" fill="rgba(0,0,0,0.4)" />
                </svg>
              </div>
              {/* Center dot */}
              <div className="absolute left-1/2 top-1/2 w-3 h-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-gold" />
            </div>
            <p className="text-lg text-brand-gold">
              {Math.round(qiblaDirection)}° {t(locale, "qibla.page.from-north")}
            </p>
            {heading != null ? (
              <p className="text-sm arabic-muted">{t(locale, "qibla.page.phone-heading")} {Math.round(heading)}°</p>
            ) : (
              <p className="text-sm arabic-muted text-center max-w-xs">
                {t(locale, "qibla.page.move-the-phone")}
              </p>
            )}
          </Card>

          {/* Info */}
          <Card className="space-y-4 py-8">
            <h2 className="text-xl text-brand-gold">{t(locale, "qibla.page.location-info")}</h2>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between border-b border-brand-gold/10 pb-2">
                <span className="arabic-muted">{t(locale, "qibla.page.latitude-short")}</span>
                <span dir="ltr">{coords.lat.toFixed(4)}°</span>
              </div>
              <div className="flex justify-between border-b border-brand-gold/10 pb-2">
                <span className="arabic-muted">{t(locale, "qibla.page.longitude-short")}</span>
                <span dir="ltr">{coords.lng.toFixed(4)}°</span>
              </div>
              {accuracy !== null && (
                <div className="flex justify-between border-b border-brand-gold/10 pb-2">
                  <span className="arabic-muted">{t(locale, "qibla.page.accuracy")}</span>
                  <span
                    className={
                      accuracy < 50
                        ? 'text-green-400'
                        : accuracy < 100
                        ? 'text-yellow-400'
                        : 'text-orange-400'
                    }
                  >
                    ±{accuracy} {t(locale, "qibla.page.metres")}
                  </span>
                </div>
              )}
              {distance != null && (
                <div className="flex justify-between border-b border-brand-gold/10 pb-2">
                  <span className="arabic-muted">{t(locale, "qibla.page.distance")}</span>
                  <span>{distance.toLocaleString(locale === 'en' ? 'en-US' : 'ar-EG')} {t(locale, "qibla.page.km")}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="arabic-muted">{t(locale, "qibla.page.direction")}</span>
                <span className="text-brand-gold">{Math.round(qiblaDirection)}° {t(locale, "qibla.page.from-north")}</span>
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() => {
                  setCoords(null);
                  setHeading(null);
                  setPermission('idle');
                  setError(null);
                  setAccuracy(null);
                }}
              >
                {t(locale, "qibla.page.change-location")}
              </Button>
              {permission !== 'granted' && (
                <Button variant="ghost" className="flex-1" onClick={requestLocation}>
                  {t(locale, "qibla.page.use-gps")}
                </Button>
              )}
            </div>
          </Card>
        </div>
      )}
    </Container>
  );
}
