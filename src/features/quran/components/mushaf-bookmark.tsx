'use client';

import { useState, useTransition } from 'react';
import { Bookmark, BookmarkCheck } from 'lucide-react';
import { toast } from 'sonner';

interface MushafBookmarkProps {
  surahId: number;
  ayahNumber: number;
  surahName: string;
  /** Whether this ayah is the currently saved bookmark */
  isCurrentBookmark: boolean;
  onBookmarkChange?: (ayahNumber: number | null) => void;
  /** Render English labels on English pages; Arabic is the default. */
  isEnglish?: boolean;
}

export function MushafBookmark({
  surahId,
  ayahNumber,
  surahName,
  isCurrentBookmark,
  onBookmarkChange,
  isEnglish = false,
}: MushafBookmarkProps) {
  const t = (ar: string, en: string) => (isEnglish ? en : ar);
  const [pending, startTransition] = useTransition();
  const [localBookmark, setLocalBookmark] = useState(isCurrentBookmark);

  const handleClick = () => {
    startTransition(async () => {
      if (localBookmark) {
        // Remove bookmark
        const res = await fetch(`/api/quran/reading-progress?surahId=${surahId}`, {
          method: 'DELETE',
          cache: 'no-store',
        }).then((response) => response.json()).catch(() => ({ success: false }));
        if (res.success) {
          setLocalBookmark(false);
          onBookmarkChange?.(null);
        }
      } else {
        // Set bookmark
        const res = await fetch('/api/quran/reading-progress', {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ surahId, ayahNumber, surahName }),
        }).then((response) => response.json()).catch(() => ({ success: false }));
        if (res.success) {
          setLocalBookmark(true);
          onBookmarkChange?.(ayahNumber);
        } else if (res.error === 'يجب تسجيل الدخول أولاً') {
          // The one message worth a notice: it tells the reader what to do next.
          toast.error(t('سجِّل دخولك لحفظ موضع القراءة', 'Sign in to save your reading position'));
        }
      }
    });
  };

  return (
    <button
      onClick={handleClick}
      disabled={pending}
      title={localBookmark ? t('إزالة علامة القراءة', 'Remove reading bookmark') : t('ضع علامة قراءة هنا', 'Set a reading bookmark here')}
      aria-label={localBookmark ? t('إزالة علامة القراءة', 'Remove reading bookmark') : t('ضع علامة قراءة هنا', 'Set a reading bookmark here')}
      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs transition-all disabled:opacity-50 ${
        localBookmark
          ? 'text-amber-400 bg-amber-400/15 hover:bg-amber-400/25'
          : 'text-muted-foreground hover:text-amber-400 hover:bg-amber-400/10'
      }`}
    >
      {localBookmark ? (
        <BookmarkCheck className="w-4 h-4" />
      ) : (
        <Bookmark className="w-4 h-4" />
      )}
      <span>{localBookmark ? t('علامتي', 'Bookmarked') : t('ضع علامة', 'Bookmark')}</span>
    </button>
  );
}
