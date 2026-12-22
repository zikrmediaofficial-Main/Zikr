"use client";

import { LocaleLink as Link } from "@/components/layout/locale-link";
import { usePathname } from "next/navigation";
import { Fragment, createElement, useEffect, useMemo, useRef, useState } from "react";
import { matchesAdminSearch } from "@/features/admin/utils/admin-search";
import {
  Activity,
  Baby,
  BadgeCheck,
  BarChart3,
  Bell,
  BookOpen,
  Bookmark,
  Calendar,
  Bot,
  Cloud,
  Code,
  Gauge,
  Globe,
  Megaphone,
  TrendingUp,
  Workflow,
  Clapperboard,
  Database,
  FilePenLine,
  FileText,
  FolderOpen,
  Gamepad2,
  HeartPulse,
  Headphones,
  Image,
  KeyRound,
  Layers,
  LayoutDashboard,
  LayoutTemplate,
  Library,
  ListChecks,
  ListTodo,
  Mic2,
  PanelsTopLeft,
  PenLine,
  Radio,
  RefreshCw,
  Rocket,
  Route,
  Search,
  SearchCheck,
  ScrollText,
  Send,
  Settings2,
  Share2,
  Shield,
  ShieldCheck,
  Smartphone,
  Swords,
  Tags,
  Users,
  UsersRound,
  Volume2,
  WandSparkles,
  X,
  type LucideIcon,
} from "lucide-react";

export type AdminNavItem = { href: string; label: string; icon: string; caption?: string };
export type AdminNavGroup = { key: string; group: string; icon: string; items: AdminNavItem[] };

const ICONS: Record<string, LucideIcon> = {
  activity: Activity,
  baby: Baby,
  "badge-check": BadgeCheck,
  "bar-chart-3": BarChart3,
  calendar: Calendar,
  bell: Bell,
  "book-open": BookOpen,
  bookmark: Bookmark,
  bot: Bot,
  cloud: Cloud,
  code: Code,
  gauge: Gauge,
  globe: Globe,
  megaphone: Megaphone,
  "trending-up": TrendingUp,
  workflow: Workflow,
  clapperboard: Clapperboard,
  database: Database,
  "file-pen-line": FilePenLine,
  "file-text": FileText,
  "folder-open": FolderOpen,
  "gamepad-2": Gamepad2,
  "heart-pulse": HeartPulse,
  headphones: Headphones,
  image: Image,
  "key-round": KeyRound,
  layers: Layers,
  "layout-dashboard": LayoutDashboard,
  "layout-template": LayoutTemplate,
  library: Library,
  "list-checks": ListChecks,
  "list-todo": ListTodo,
  "mic-2": Mic2,
  "panels-top-left": PanelsTopLeft,
  "pen-line": PenLine,
  radio: Radio,
  "refresh-cw": RefreshCw,
  rocket: Rocket,
  route: Route,
  search: Search,
  "search-check": SearchCheck,
  "scroll-text": ScrollText,
  send: Send,
  "settings-2": Settings2,
  "share-2": Share2,
  shield: Shield,
  "shield-check": ShieldCheck,
  smartphone: Smartphone,
  swords: Swords,
  tags: Tags,
  users: Users,
  "users-round": UsersRound,
  "volume-2": Volume2,
  "wand-sparkles": WandSparkles,
};

function resolveIcon(name: string | undefined, fallback: LucideIcon = Activity) {
  return (name && ICONS[name]) || fallback;
}

export function AdminIcon({ name, size = 16, strokeWidth = 1.8, className }: { name?: string; size?: number; strokeWidth?: number; className?: string }) {
  const Icon = resolveIcon(name);
  return createElement(Icon, { size, strokeWidth, "aria-hidden": true, className });
}

function isRouteMatch(pathname: string, href: string) {
  return href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

function getActiveHref(pathname: string, groups: AdminNavGroup[]) {
  return groups
    .flatMap((group) => group.items)
    .filter((item) => isRouteMatch(pathname, item.href))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

function GroupHeading({ group, count }: { group: AdminNavGroup; count?: boolean }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2 px-3 text-[10px] font-bold tracking-wide text-ink-faint" dir="rtl">
      <span className="inline-flex min-w-0 items-center gap-2">
        <AdminIcon name={group.icon} size={14} />
        <span className="truncate">{group.group}</span>
      </span>
      {count ? <span className="rounded-full border border-brand-gold/10 px-1.5 py-0.5 text-[9px] text-ink-faint">{group.items.length}</span> : null}
    </div>
  );
}

function NavCaption({ caption, className = "" }: { caption: string; className?: string }) {
  return (
    <p className={`flex items-center gap-1.5 px-3 pt-3 pb-1 text-[10px] font-semibold tracking-wide text-brand-gold ${className}`} dir="rtl">
      <span aria-hidden="true" className="h-px w-3 bg-brand-gold/30" />
      <span className="truncate">{caption}</span>
    </p>
  );
}

function NavItemLink({ item, active, compact = false }: { item: AdminNavItem; active: boolean; compact?: boolean }) {
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`group flex items-center gap-2.5 rounded-xl border text-sm transition-colors ${compact ? "px-2.5 py-2 text-xs" : "px-3 py-2.5"} ${active ? "border-brand-gold/25 bg-brand-gold/15 text-brand-gold" : "border-transparent text-ink-soft hover:border-brand-gold/15 hover:bg-brand-gold/8 hover:text-brand-gold"}`}
      dir="rtl"
    >
      <AdminIcon name={item.icon} size={compact ? 14 : 16} strokeWidth={active ? 2.2 : 1.8} className="shrink-0" />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {active ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-gold" aria-hidden="true" /> : null}
    </Link>
  );
}

export function AdminSidebar({ groups }: { groups: AdminNavGroup[] }) {
  const pathname = usePathname();
  const activeHref = getActiveHref(pathname, groups);
  const [query, setQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const filteredGroups = useMemo(() => {
    return groups
      .map((group) => ({ ...group, items: group.items.filter((item) => matchesAdminSearch(query, item.label, item.href, group.group)) }))
      .filter((group) => group.items.length > 0);
  }, [groups, query]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (!target || target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (!searchInputRef.current || searchInputRef.current.getClientRects().length === 0) return;
      event.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  // The nav is taller than the viewport at every admin route: 61 links across ten
  // groups. With a min-height it stretched the flex row to its own height, so a short
  // page ended its content a third of the way down and left the rest empty cream. It
  // now owns its own scroll and stops at the viewport, and the page ends with its content.
  return (
    <aside data-admin-nav className="hidden w-72 shrink-0 flex-col overflow-y-auto border-l border-brand-gold/12 bg-paper-raised lg:flex" style={{ height: "calc(100vh - 4rem)", maxHeight: "calc(100vh - 4rem)", position: "sticky", top: "4rem" }}>
      <div className="border-b border-brand-gold/10 px-5 py-5">
        <div className="flex items-center gap-3" dir="rtl">
          <span className="rounded-xl border border-brand-gold/20 bg-brand-gold/10 p-2 text-brand-gold"><LayoutDashboard size={18} aria-hidden="true" /></span>
          <div>
            <p className="text-sm font-bold text-brand-gold">لوحة التحكم الموحدة</p>
            <p className="mt-1 text-[11px] text-ink-soft">مركز إدارة وتشغيل منصة ذِكر</p>
          </div>
        </div>
      </div>
      <div className="px-4 pt-4">
        <label className="relative block">
          <span className="sr-only">البحث في أقسام الإدارة</span>
          <Search aria-hidden="true" size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-faint" />
          <input ref={searchInputRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث في الأقسام..." aria-keyshortcuts="/" className="w-full rounded-xl border border-brand-gold/10 bg-white py-2.5 pl-10 pr-10 text-sm text-ink outline-none placeholder:text-ink-faint focus:border-brand-gold/35" />
          {query ? <button type="button" onClick={() => setQuery("")} aria-label="مسح بحث أقسام الإدارة" className="absolute left-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-faint transition hover:bg-brand-gold/10 hover:text-brand-gold"><X size={14} aria-hidden="true" /></button> : null}
        </label>
        <p className="mt-2 text-[10px] text-ink-faint" aria-live="polite">{query ? `${filteredGroups.reduce((total, group) => total + group.items.length, 0)} نتيجة مطابقة` : "اضغط / للبحث السريع"}</p>
      </div>
      <nav className="flex-1 overflow-y-auto p-4" aria-label="التنقل الموحد في لوحة الإدارة">
        {filteredGroups.map((group) =>
          group.key === "home" ? (
            // المثبت أعلى القائمة: لوحة التحكم صفحة هبوط، لا قسمًا. بلا عنوان ولا عدّاد.
            <section key={group.key} className="mb-4 border-b border-brand-gold/10 pb-4">
              <ul className="space-y-1" role="list">
                {group.items.map((item) => (
                  <li key={item.href}>
                    <NavItemLink item={item} active={item.href === activeHref} />
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <section key={group.key} className="mb-5">
              <GroupHeading group={group} count />
              <ul className="space-y-1" role="list">
                {group.items.map((item) => (
                  <li key={item.href}>
                    {item.caption ? <NavCaption caption={item.caption} /> : null}
                    <NavItemLink item={item} active={item.href === activeHref} />
                  </li>
                ))}
              </ul>
            </section>
          ),
        )}
        {!filteredGroups.length ? <p className="rounded-xl border border-brand-gold/10 p-4 text-center text-xs text-ink-faint">لا توجد صفحة مطابقة للبحث.</p> : null}
      </nav>
      <div className="border-t border-brand-gold/10 px-4 py-4 text-center text-[10px] text-ink-faint" dir="rtl">صلاحيات حسب الدور · بيانات مباشرة · سجل تدقيق مركزي</div>
    </aside>
  );
}

export function AdminMobileNav({ groups }: { groups: AdminNavGroup[] }) {
  const pathname = usePathname();
  const activeHref = getActiveHref(pathname, groups);
  // المجموعة المثبتة ليست قسمًا: تُعرض كرابط منزل في الصف العلوي، ولا تدخل قائمة الأقسام.
  const homeGroup = groups.find((group) => group.key === "home");
  const sections = useMemo(() => groups.filter((group) => group.key !== "home"), [groups]);
  const activeGroup = useMemo(() => sections.find((group) => group.items.some((item) => item.href === activeHref)) ?? sections[0], [activeHref, sections]);
  // Collapsed by default. This used to open on the active group, so on a phone the
  // first screen of every admin page was a menu instead of the page.
  const [expanded, setExpanded] = useState(false);
  const [open, setOpen] = useState<string | null>(activeGroup?.group ?? null);
  const [mobileQuery, setMobileQuery] = useState("");
  const activeItemLabel = useMemo(
    () => groups.flatMap((group) => group.items).find((item) => item.href === activeHref)?.label ?? "اختر قسمًا",
    [groups, activeHref],
  );
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
  const filteredMobileGroups = useMemo(() => {
    if (!mobileQuery.trim()) return [];
    return sections
      .map((group) => ({ ...group, items: group.items.filter((item) => matchesAdminSearch(mobileQuery, item.label, item.href, group.group)) }))
      .filter((group) => group.items.length > 0);
  }, [sections, mobileQuery]);

  useEffect(() => setOpen(activeGroup?.group ?? null), [activeGroup?.group]);
  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (!target || target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      event.preventDefault();
      // The field only exists while the panel is open, so open it first and then
      // focus, still refusing to focus a field that is not on screen.
      setExpanded(true);
      window.setTimeout(() => {
        if (!mobileSearchInputRef.current || mobileSearchInputRef.current.getClientRects().length === 0) return;
        mobileSearchInputRef.current.focus();
      }, 0);
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  return (
    <nav data-admin-nav className="border-b border-brand-gold/15 bg-paper-raised lg:hidden" aria-label="التنقل السريع في لوحة الإدارة">
      <div className="flex items-center gap-2 px-3 py-2" dir="rtl">
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          aria-controls="admin-mobile-panel"
          className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-brand-gold/15 bg-white px-3 py-2 text-right text-sm text-ink"
        >
          <span className="min-w-0 truncate">
            <span className="text-ink-soft">أقسام الإدارة · </span>
            <span className="font-semibold text-brand-gold">{activeItemLabel}</span>
          </span>
          <span aria-hidden="true" className={"shrink-0 text-brand-gold transition " + (expanded ? "rotate-180" : "")}>
            ▾
          </span>
        </button>
        {homeGroup?.items.map((item) => (
          <Link key={item.href} href={item.href} aria-current={item.href === activeHref ? "page" : undefined} className="shrink-0 rounded-xl border border-brand-gold/25 px-3 py-2 text-xs text-brand-gold/80 transition hover:bg-brand-gold/5">{item.label}</Link>
        ))}
        <Link href="/" className="shrink-0 rounded-xl border border-brand-gold/25 px-3 py-2 text-xs text-brand-gold/80 transition hover:bg-brand-gold/5">عرض الموقع</Link>
      </div>
      {expanded ? (
        <div id="admin-mobile-panel" className="space-y-2 px-3 pb-3">
          <label className="relative block">
            <span className="sr-only">البحث في صفحات الإدارة على الهاتف</span>
            <Search aria-hidden="true" size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-faint" />
            <input ref={mobileSearchInputRef} value={mobileQuery} onChange={(event) => setMobileQuery(event.target.value)} placeholder="ابحث في صفحات الإدارة..." aria-label="البحث في صفحات الإدارة" aria-keyshortcuts="/" autoComplete="off" className="w-full rounded-xl border border-brand-gold/10 bg-white py-2.5 pl-10 pr-10 text-sm text-ink outline-none placeholder:text-ink-faint focus:border-brand-gold/35" />
            {mobileQuery ? <button type="button" onClick={() => setMobileQuery("")} aria-label="مسح بحث صفحات الإدارة" className="absolute left-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-faint transition hover:bg-brand-gold/10 hover:text-brand-gold"><X size={14} aria-hidden="true" /></button> : null}
          </label>
          <div className="flex items-center gap-2" dir="rtl">
            <label className="sr-only" htmlFor="admin-mobile-group">اختيار مجموعة الإدارة</label>
            <select id="admin-mobile-group" aria-label="اختيار مجموعة الإدارة" value={open ?? ""} onChange={(event) => { setMobileQuery(""); setOpen(event.target.value || null); }} className="min-w-0 flex-1 rounded-xl border border-brand-gold/15 bg-white px-3 py-3 text-sm text-ink outline-none focus:border-brand-gold/40">
              <option value="">اختر مجموعة الإدارة</option>
              {sections.map((group) => <option key={group.key} value={group.group}>{group.group} ({group.items.length})</option>)}
            </select>
          </div>
          {mobileQuery.trim() ? (
            <div className="space-y-3 rounded-xl border border-brand-gold/10 bg-paper-sunk p-2" role="region" aria-label="نتائج البحث في صفحات الإدارة">
              {filteredMobileGroups.length ? filteredMobileGroups.map((group) => <section key={group.key}><GroupHeading group={group} /><div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3" dir="rtl">{group.items.map((item) => <NavItemLink key={item.href} item={item} active={item.href === activeHref} compact />)}</div></section>) : <p className="px-2 py-3 text-center text-xs text-ink-soft" role="status" dir="rtl">لا توجد صفحة مطابقة للبحث.</p>}
            </div>
          ) : open ? (
            <div className="rounded-xl border border-brand-gold/10 bg-paper-sunk p-2">
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3" dir="rtl">
                {(groups.find((group) => group.group === open)?.items ?? []).map((item) => (
                  <Fragment key={item.href}>
                    {item.caption ? <NavCaption caption={item.caption} className="col-span-full px-1 pt-1" /> : null}
                    <NavItemLink item={item} active={item.href === activeHref} compact />
                  </Fragment>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </nav>
  );
}
