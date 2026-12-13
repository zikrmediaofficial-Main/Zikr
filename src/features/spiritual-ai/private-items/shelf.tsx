'use client';

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { usePathname } from 'next/navigation';
import { LocaleLink } from '@/components/layout/locale-link';
import { useAuthState } from '@/components/layout/auth-state-provider';
import { ITEMS_CHANGED, readShelf } from './store';
import { showLaylShelf } from './placement';
import { pickMessage, promptMessages, SHELF_REPLY, WAIT, type Cadence, type ShelfMessage } from './messages';

type Placement = { edge: 'left' | 'right'; fraction: number };
const placementKey = 'zikr:layl-position';
const initial = (en: boolean): Placement => ({ edge: en ? 'right' : 'left', fraction: 1 });
const blank = (): Cadence => ({ last: 0, dismissed: {} });
function readCadence(key: string): Cadence {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null');
    return data && typeof data.last === 'number' && data.dismissed ? data : blank();
  } catch { return blank(); }
}

export function LaylShelf({ locale }: { locale: 'ar' | 'en' }) {
  const path = usePathname();
  const { user } = useAuthState();
  const visible = Boolean(path && showLaylShelf(path));
  const en = locale === 'en';
  const scope = user === undefined ? undefined : user?.id ?? 'guest';
  const [placement, setPlacement] = useState<Placement>(() => initial(en));
  const [preview, setPreview] = useState<{ x: number; fraction: number }>();
  const layer = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const suppressTap = useRef(false);
  const [chosen, setChosen] = useState<{ scope: string; message: ShelfMessage }>();
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(placementKey) ?? 'null');
      if ((saved?.edge === 'left' || saved?.edge === 'right') && Number.isFinite(saved.fraction)) {
        setPlacement({ edge: saved.edge, fraction: Math.max(0, Math.min(1, saved.fraction)) });
      } else setPlacement(initial(en));
    } catch { setPlacement(initial(en)); }
  }, [en]);
  useEffect(() => {
    if (!visible || !scope) return;
    let live = true;
    const key = `zikr:layl-cadence:${scope}`;
    const timer = setTimeout(() => void (async () => {
      const cached = readCadence(key);
      if (cached.last > 0 && Date.now() - cached.last < WAIT) return;
      const notes = user ? await readShelf(user.id).catch(() => []) : [];
      if (!live) return;
      const now = Date.now();
      const history = readCadence(key);
      const picked = pickMessage(notes.map(note => ({
        id: note.id, kind: 'note', body: en ? `You left yourself this note: “${note.body}”` : `كنت سايب لنفسك ملاحظة: «${note.body}»`,
      })), promptMessages(en), history, now);
      if (!picked) return;
      // If the browser won't remember a dismissal, leave the card off rather than nag.
      try { localStorage.setItem(key, JSON.stringify({ ...history, last: now })); } catch { return; }
      setChosen({ scope, message: picked });
    })(), 1400);
    const onItemsChanged = () => {
      live = false;
      setChosen(old => old?.message.kind === 'note' ? undefined : old);
    };
    window.addEventListener(ITEMS_CHANGED, onItemsChanged);
    return () => {
      live = false;
      clearTimeout(timer);
      window.removeEventListener(ITEMS_CHANGED, onItemsChanged);
    };
  }, [visible, scope, user, en]);
  if (!visible) return null;
  const name = en ? 'Layl, your spiritual companion' : 'ليل، رفيقك الروحي';
  const message = scope && chosen?.scope === scope ? chosen.message : null;
  function dismiss() {
    if (!scope || !message) return;
    const key = `zikr:layl-cadence:${scope}`;
    const h = readCadence(key);
    h.last = Date.now();
    h.dismissed[message.id] = { times: (h.dismissed[message.id]?.times ?? 0) + 1, at: h.last };
    try { localStorage.setItem(key, JSON.stringify(h)); } catch { /* still dismiss immediately */ }
    setChosen(undefined);
  }
  function position(next: Placement) {
    setPlacement(next);
    try { localStorage.setItem(placementKey, JSON.stringify(next)); } catch { /* session only */ }
  }
  function track(event: PointerEvent<HTMLAnchorElement>) {
    const active = drag.current;
    const area = layer.current?.getBoundingClientRect();
    if (!active || active.id !== event.pointerId || !area) return;
    if (!active.moved && Math.hypot(event.clientX - active.x, event.clientY - active.y) < 7) return;
    active.moved = true;
    const fraction = Math.max(0, Math.min(1, (event.clientY - area.top) / area.height));
    setPreview({ x: Math.max(24, Math.min(area.width - 24, event.clientX)), fraction });
  }
  function finish(event: PointerEvent<HTMLAnchorElement>, canceled = false) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    if (active.moved && !canceled) {
      suppressTap.current = true;
      const area = layer.current?.getBoundingClientRect();
      if (area) position({ edge: event.clientX < area.width / 2 ? 'left' : 'right', fraction: Math.max(0, Math.min(1, (event.clientY - area.top) / area.height)) });
    }
    drag.current = null;
    setPreview(undefined);
  }
  const left = placement.edge === 'left';
  return (
    <div ref={layer} data-layl-overlay className="pointer-events-none fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] top-[calc(4.5rem+env(safe-area-inset-top))] z-30 lg:bottom-5 lg:top-20 [@media(max-height:300px)]:hidden">
      <div data-layl-edge={placement.edge} data-layl-state={message ? 'message' : 'rest'}
        className="absolute isolate" style={{
          top: `clamp(26px, ${(preview?.fraction ?? placement.fraction) * 100}%, calc(100% - 26px))`,
          left: preview ? preview.x - 24 : left ? 8 : undefined,
          right: preview || left ? undefined : 8,
          transform: 'translateY(-50%)',
        }}>
        <LocaleLink href="/spiritual-ai" prefetch={false} aria-label={name} draggable={false}
          onPointerDown={event => {
            if (!event.isPrimary || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            suppressTap.current = false;
            drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
          }} onPointerMove={track} onPointerUp={event => finish(event)} onPointerCancel={event => finish(event, true)}
          onClick={event => { if (suppressTap.current && event.detail > 0) { event.preventDefault(); suppressTap.current = false; } }}
          onKeyDown={event => {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'ArrowUp' || event.key === 'ArrowDown') {
              event.preventDefault();
              const edge = event.key === 'ArrowLeft' ? 'left' : event.key === 'ArrowRight' ? 'right' : placement.edge;
              const offset = event.key === 'ArrowUp' ? -0.12 : event.key === 'ArrowDown' ? 0.12 : 0;
              position({ edge, fraction: Math.max(0, Math.min(1, placement.fraction + offset)) });
            }
          }}
          className="pointer-events-auto grid h-12 w-12 touch-none select-none place-items-center rounded-full border border-[#a18952] bg-[#fbf7ef] shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0e4b45]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/video/shows/layl/avatar-512.png" alt="" width={44} height={44} draggable={false} className="rounded-full object-cover" />
        </LocaleLink>
        {message && !preview && <div className={`pointer-events-auto absolute bottom-0 w-[min(14rem,calc(100dvw-5rem))] sm:w-[min(20rem,calc(100dvw-5rem))] rounded-2xl border border-[#cfc5a9] bg-[#fbf7ef] py-2 ps-3 pe-11 text-[#253b32] shadow-md ${left ? 'left-[calc(100%+0.5rem)]' : 'right-[calc(100%+0.5rem)]'}`} style={{ bottom: (placement.fraction < 0.18 ? 'auto' : 0), top: placement.fraction < 0.18 ? 0 : 'auto' }}>
          <LocaleLink href="/spiritual-ai" prefetch={false} className="block rounded-sm text-sm font-medium leading-5 focus-visible:outline-2 focus-visible:outline-[#0e4b45]" onClick={() => {
            try { sessionStorage.setItem(SHELF_REPLY, JSON.stringify({ id: message.id, kind: message.kind, owner: message.kind === 'note' ? scope : null, at: Date.now() })); } catch { /* route still opens */ }
          }}><span dir="auto" className="line-clamp-2 break-words">{message.body}</span></LocaleLink>
          {message.href && <LocaleLink href={message.href} prefetch={false} className="block text-[11px] leading-4 text-[#3b604f] underline">{message.source}</LocaleLink>}
          <button type="button" onClick={dismiss} aria-label={en ? 'Dismiss message' : 'إخفاء الرسالة'} className="absolute end-0 top-0 grid h-11 w-11 place-items-center rounded-full text-[#3e5c50] hover:bg-[#ede6d6] focus-visible:outline-2 focus-visible:outline-[#0e4b45]">×</button>
        </div>}
      </div>
    </div>
  );
}
