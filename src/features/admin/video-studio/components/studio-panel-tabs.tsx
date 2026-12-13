"use client";

import { useState, type ReactNode } from "react";

export type StudioPanelTab = {
  id: string;
  label: string;
  content: ReactNode;
};

/**
 * لوحات الاستوديو.
 *
 * The studio used to be one door among fourteen in the video factory: sources,
 * scripts, voices, visuals and asset rights each had their own page, so the
 * operator left the studio to look something up and came back to an empty form.
 * They are panels on this page now. The creation panel stays mounted while
 * another panel is open, so switching to look at a source never throws away a
 * video half-written.
 */
export default function StudioPanelTabs({
  tabs,
  initial,
}: {
  tabs: StudioPanelTab[];
  initial?: string;
}) {
  const [active, setActive] = useState(() =>
    initial && tabs.some((tab) => tab.id === initial) ? initial : tabs[0]?.id ?? ""
  );

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="لوحات استوديو الفيديو"
        className="flex flex-wrap gap-2 rounded-2xl border border-brand-gold/10 bg-black/20 p-2"
      >
        {tabs.map((tab) => {
          const selected = tab.id === active;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`studio-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`studio-panel-${tab.id}`}
              onClick={() => setActive(tab.id)}
              className={`rounded-xl border px-3 py-2 text-sm transition sm:px-4 ${
                selected
                  ? "border-brand-gold/40 bg-brand-gold/15 font-bold text-brand-gold"
                  : "border-brand-gold/10 text-brand-cream/60 hover:border-brand-gold/25 hover:text-brand-gold"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`studio-panel-${tab.id}`}
          aria-labelledby={`studio-tab-${tab.id}`}
          hidden={tab.id !== active}
          className="focus:outline-none"
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}
