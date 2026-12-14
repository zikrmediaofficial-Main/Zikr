'use client';
import { useEffect, useState } from 'react';
import { useAuthState } from '@/components/layout/auth-state-provider';
import { promptMessages, SHELF_REPLY } from './messages';
import { readReplyNote } from './store';

export function LaylReplyContext({ locale }: { locale: 'ar' | 'en' }) {
  const { user } = useAuthState();
  const en = locale === 'en';
  const [context, setContext] = useState<{ body: string; owner?: string; source?: string }>();
  useEffect(() => {
    if (user === undefined) return;
    let live = true;
    let msg;
    try { msg = JSON.parse(sessionStorage.getItem(SHELF_REPLY) ?? 'null'); } catch { return; }
    if (!msg || typeof msg.id !== 'string' || typeof msg.at !== 'number' || Date.now() - msg.at > 15 * 60 * 1000) return;
    if (msg.kind === 'note') {
      if (!user || msg.owner !== user.id) return;
      void readReplyNote(user.id, msg.id).then(body => {
        if (live && body) setContext({ body, owner: user.id });
      }).catch(() => {});
    } else {
      const prompt = promptMessages(en).find(item => item.id === msg.id);
      if (prompt) setContext({ body: prompt.body, source: prompt.source });
    }
    return () => { live = false; };
  }, [user, en]);
  if (!context || (context.owner && context.owner !== user?.id)) return null;
  return <aside className="rounded-xl border border-[#cfc5a9] bg-[#fbf7ef] p-3 text-sm text-[#253b32]">
    <div className="flex justify-between gap-3"><strong>{en ? 'Layl’s message' : 'رسالة من ليل'}</strong>
      <button type="button" aria-label={en ? 'Clear context' : 'إخفاء الرسالة'} onClick={() => {
        try { sessionStorage.removeItem(SHELF_REPLY); } catch { /* ignore */ }
        setContext(undefined);
      }}>×</button></div>
    <p dir="auto" className="break-words">{context.body}</p>
    {context.source && <p className="text-xs">{context.source}</p>}
    <p className="mt-1 text-xs">{en ? 'You can reply in the chat below.' : 'تقدر تردّ في الشات تحت.'}</p>
  </aside>;
}
