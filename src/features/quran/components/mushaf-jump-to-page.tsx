"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLanguage } from "@/components/layout/language-provider";
import { rangeFigure } from "@/lib/i18n/bidi-figures";

/**
 * Jump straight to a mushaf page by its number. The index lists surahs, so a
 * reader who knows the page number had no way in except scrolling the list.
 */
export function MushafJumpToPage({ totalPages }: { totalPages: number }) {
  const { isEnglish } = useLanguage();
  const router = useRouter();
  const [value, setValue] = useState("");

  const go = () => {
    const page = Number(value);
    if (!Number.isInteger(page) || page < 1 || page > totalPages) return;
    router.push(`/mushaf/${page}`);
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        go();
      }}
      className="mx-auto flex w-full max-w-xs items-center gap-2 rounded-full border border-[#0e4b45]/20 bg-white p-1.5 ps-4 shadow-sm"
    >
      <label htmlFor="mushaf-page-jump" className="shrink-0 text-xs text-[#4c5b54]">
        {isEnglish ? "Page" : "صفحة"}
      </label>
      <input
        id="mushaf-page-jump"
        inputMode="numeric"
        pattern="[0-9]*"
        value={value}
        onChange={(event) => setValue(event.target.value.replace(/[^0-9]/g, ""))}
        placeholder={rangeFigure(1, totalPages, { numberLocale: isEnglish ? "en-US" : "ar-EG" })}
        className="min-h-9 w-full min-w-0 bg-transparent text-center text-sm tabular-nums text-[#12211c] outline-none placeholder:text-[#6d7b73]"
        aria-label={isEnglish ? `Mushaf page number, 1 to ${totalPages}` : `رقم صفحة المصحف من ١ إلى ${totalPages}`}
      />
      <button
        type="submit"
        className="shrink-0 rounded-full bg-brand-gold px-4 py-2 text-xs font-bold text-black transition hover:bg-[#e1c27d]"
      >
        {isEnglish ? "Go" : "انتقال"}
      </button>
    </form>
  );
}
