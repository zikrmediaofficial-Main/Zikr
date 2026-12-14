"use client";

import { Component, type ReactNode } from "react";

/**
 * A boundary around one panel, not around the page.
 *
 * Twice in one day a single value took the whole panel down: an Intl format call that threw on a
 * style-plus-named-parts combination blanked the analytics screen, and a queue payload with a
 * different shape blanked the publishing screen. The route already has error.tsx, so in the app
 * that becomes "the whole module failed", which is the same cost to the reader: one wrong number
 * and every other card on the screen is gone with it.
 *
 * A missing number should cost a number. So a panel that throws renders its own small failure in
 * its own place, says which panel it was, keeps the digest the console line also carries, and
 * offers a retry that re-renders just this subtree. The rest of the screen keeps working.
 *
 * Wrapping is not enough on its own, and the first attempt proved it the hard way. JSX children are
 * evaluated while the parent renders, before React ever enters the boundary, so a screen that reads
 * a payload inline:
 *
 *   <AdminPanelBoundary title="التحليلات">
 *     <p>{socialAnalytics.audience.youtube.channelName}</p>
 *   </AdminPanelBoundary>
 *
 * throws in the parent's render, above the boundary, and the whole page goes blank exactly as it did
 * before. For the boundary to catch anything, the panel has to be its own component: the read moves
 * into a child, the child renders below the boundary, and its throw lands there. That extraction is
 * the work a boundary needs, and a boundary added without it is decoration.
 *
 * The second way this fails is quieter, and it caught the publishing queue: a panel is not wrapped
 * until every place that renders its data is a child. The queue's table was wrapped and the page
 * still blanked, because the same row title was also rendered by the phone-card list, which lived in
 * the screen's own JSX. One value, two renderings, one of them above the boundary. So when a panel
 * has a second rendering (a phone layout, a summary, a detail view), each of those is its own child
 * or the boundary covers none of them.
 */
type Props = { title: string; children: ReactNode };
type State = { error: Error | null };

export class AdminPanelBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    // The panel name is what ties the console line to the card the reader saw, the same way the
    // route boundary's digest does for a whole page.
    console.error("[admin] panel error", {
      panel: this.props.title,
      message: error.message,
      componentStack: info.componentStack ?? null,
    });
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <section
        role="alert"
        className="rounded-2xl border border-red-500/20 bg-red-500/5 p-4"
      >
        <p className="text-sm font-semibold text-red-200">
          تعذّر عرض لوحة «{this.props.title}»، وبقية الصفحة تعمل.
        </p>
        <p className="mt-1 text-xs leading-6 text-brand-cream/55">
          هذا خطأ في هذه اللوحة وحدها، وليس صفرًا ولا فراغًا: القيمة التي وصلت إليها غير صالحة.
        </p>
        <p className="mt-1 text-[11px] text-brand-cream/35" dir="ltr">
          {error.message}
        </p>
        <button
          type="button"
          onClick={() => this.setState({ error: null })}
          className="mt-3 rounded-lg border border-red-400/25 bg-red-400/10 px-3 py-1.5 text-xs font-semibold text-red-100 hover:bg-red-400/20"
        >
          إعادة المحاولة
        </button>
      </section>
    );
  }
}
