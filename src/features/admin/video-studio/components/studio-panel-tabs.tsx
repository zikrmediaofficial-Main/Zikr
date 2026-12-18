"use client";

import { useState, type ReactNode } from "react";

export type StudioPanelTab = {
  id: string;
  label: string;
  content: ReactNode;
};

export type StudioPanelGroup = {
  id: string;
  label: string;
  hint: string;
  tabs: StudioPanelTab[];
};

/**
 * لوحات الاستوديو، في ثلاث مجموعات.
 *
 * The studio used to be one door among fourteen in the video factory: sources, scripts, voices,
 * visuals and asset rights each had their own page, so the operator left the studio to look
 * something up and came back to an empty form. They became panels on one page, and then twelve
 * panels arrived in a single scrolling row - a row that needed 1,161px and had 934. A row that
 * scrolls sideways inside a page that also scrolls looks like a bug on a phone: nothing says there
 * is more to the right. The tabs wrap now, and the groups keep the wrapped rows short.
 *
 * The grouping follows what a person is trying to do rather than what the code owns. Making
 * something new is one intent; finding and reusing what already exists is another; changing how the
 * factory behaves is a third. A generator and a voice file are not two of the same thing, and putting
 * them side by side made both harder to find.
 *
 * Every panel still renders while another is open, in every group, so switching group never throws
 * away a half-written video. `?panel=` still opens a panel directly, whichever group holds it.
 */
export default function StudioPanelTabs({
  tabs,
  groups,
  initial,
}: {
  tabs?: StudioPanelTab[];
  groups?: StudioPanelGroup[];
  initial?: string;
}) {
  const resolvedGroups: StudioPanelGroup[] =
    groups && groups.length
      ? groups
      : [{ id: "all", label: "اللوحات", hint: "", tabs: tabs ?? [] }];

  const initialGroup =
    resolvedGroups.find((group) => group.tabs.some((tab) => tab.id === initial))?.id ??
    resolvedGroups[0]?.id ??
    "";

  const [group, setGroup] = useState(initialGroup);
  const [active, setActive] = useState(() =>
    initial && resolvedGroups.some((entry) => entry.tabs.some((tab) => tab.id === initial))
      ? initial
      : resolvedGroups[0]?.tabs[0]?.id ?? "",
  );

  const current = resolvedGroups.find((entry) => entry.id === group) ?? resolvedGroups[0];

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="مجموعات لوحات استوديو الفيديو"
        className="grid grid-cols-3 gap-2"
      >
        {resolvedGroups.map((entry) => {
          const selected = entry.id === current?.id;
          return (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setGroup(entry.id)}
              className={`rounded-2xl border p-2 text-right transition sm:p-3 ${
                selected
                  ? "border-brand-gold/40 bg-brand-gold/10"
                  : "border-brand-gold/10 bg-black/10 hover:border-brand-gold/25"
              }`}
            >
              <span className={`block text-xs font-bold sm:text-sm ${selected ? "text-brand-gold" : "text-brand-cream/75"}`}>
                {entry.label}
              </span>
              <span className="mt-1 hidden text-[11px] leading-5 text-brand-cream/40 sm:block">{entry.hint}</span>
            </button>
          );
        })}
      </div>

      <div
        role="tablist"
        aria-label="لوحات المجموعة"
        className="flex flex-wrap items-center gap-2 rounded-2xl border border-brand-gold/10 bg-black/20 p-2"
      >
        {(current?.tabs ?? []).map((tab) => {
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
              className={`whitespace-nowrap rounded-xl border px-3 py-2 text-sm transition sm:px-4 ${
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

      {resolvedGroups.flatMap((entry) =>
        entry.tabs.map((tab) => (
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
        )),
      )}
    </div>
  );
}
