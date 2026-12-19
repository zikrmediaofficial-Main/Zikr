"use client";

/**
 * The queue's five status tiles, as their own component.
 *
 * Each tile is a button that filters the queue, so this is the one surface on the screen that cannot
 * be an AdminCard: a card is a section, and a section cannot be pressed. It stays a button drawn with
 * the card's own tokens, and it lives here so the count it shows is rendered below the panel
 * boundary rather than in the screen's own render.
 */
export type QueueSummaryTile<Status extends string = string> = {
  status: Status;
  label: string;
  /** Already formatted, including "…" while the first read is in flight. */
  count: string;
};

export function QueueSummaryTiles<Status extends string>({
  tiles,
  activeFilter,
  onToggle,
}: {
  tiles: readonly QueueSummaryTile<Status>[];
  activeFilter: string;
  onToggle: (status: Status) => void;
}) {
  return (
    <section className="grid grid-cols-2 gap-2 md:grid-cols-5">
      {tiles.map((tile) => (
        <button
          key={tile.status}
          type="button"
          onClick={() => onToggle(tile.status)}
          className={`rounded-2xl border p-4 text-right ${activeFilter === tile.status ? "border-brand-gold/40 bg-brand-gold/10" : "border-brand-gold/10 bg-black/15"}`}
        >
          <div className="text-xs text-brand-cream/50">{tile.label}</div>
          <div className="mt-1 text-2xl font-bold text-brand-gold">{tile.count}</div>
        </button>
      ))}
    </section>
  );
}
