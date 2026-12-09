'use client';

import Image from 'next/image';
import { useMemo, useState } from 'react';
import { cn } from '@/lib/utils';

type LogoVariant = 'default' | 'gold';
type LogoTheme = 'light' | 'dark' | 'auto';

// The Shamsa lockup (chosen 2026-12-09): eight-point star with the aperture of light and a
// geometric Kufi wordmark, gold on deep teal. Rendered from the kit's SVG masters at 640 px
// wide, so the header keeps its 160 px box and nothing shifts. The reversed file is the same
// mark in pale gold for dark surfaces.
const DEFAULT_LOGOS: Record<LogoVariant, string> = {
  default: '/branding/zikr-logo-lockup.png',
  gold: '/branding/zikr-logo-lockup-reversed.png',
};

interface LogoProps {
  alt?: string;
  className?: string;
  width?: number;
  height?: number;
  priority?: boolean;
  variant?: LogoVariant;
  theme?: LogoTheme;
  srcOverride?: string | null;
}

export function Logo({
  alt = 'ZIKR logo',
  className,
  width = 160,
  height = 64,
  priority = false,
  variant = 'default',
  theme = 'auto',
  srcOverride,
}: LogoProps) {
  const [failed, setFailed] = useState(false);
  const logoPath = useMemo(() => srcOverride || DEFAULT_LOGOS[variant], [srcOverride, variant]);

  if (failed) {
    return (
      <span
        role="img"
        aria-label={alt}
        className={cn(
          'inline-flex items-center justify-center font-arabic font-bold text-brand-gold',
          theme === 'dark' && 'brightness-110 contrast-110',
          theme === 'light' && 'brightness-95',
          className,
        )}
        style={{ minWidth: width, minHeight: height }}
      >
        ذِكرٌ
      </span>
    );
  }

  return (
    <Image
      src={logoPath}
      alt={alt}
      width={width}
      height={height}
      priority={priority}
      sizes='(max-width: 640px) 120px, (max-width: 1024px) 150px, 160px'
      onError={() => setFailed(true)}
      className={cn(
        'h-auto w-auto max-w-full object-contain transition-opacity',
        theme === 'dark' && 'brightness-110 contrast-110',
        theme === 'light' && 'brightness-95',
        className,
      )}
    />
  );
}
