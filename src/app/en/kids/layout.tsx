import { KidsSectionNavigation } from "@/features/kids/components/kids-section-navigation";

/**
 * The English kids tree needs the same `.kids-room` scope as the Arabic one.
 *
 * Without it every English kids page rendered against the adult paper rules while the
 * kids components kept their dark-surface colours: ink on a dark hero (1.06:1) and
 * pastel emerald labels on white cards (1.38:1) on /en/kids/games. The wrapper is the
 * room, not a language, so both trees get it.
 */
export default function EnglishKidsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="kids-room">
      <KidsSectionNavigation />
      {children}
    </div>
  );
}
