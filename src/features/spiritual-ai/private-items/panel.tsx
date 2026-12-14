'use client';

import { useEffect, useState } from 'react';
import { useAuthState } from '@/components/layout/auth-state-provider';
import { LocaleLink } from '@/components/layout/locale-link';
import { deletePrivateItem, ITEMS_CHANGED, listPrivateItems, PAGE_SIZE, REMINDER_SOURCES, savePrivateItem, setNoteVisibility, type ItemKind, type PrivateItem, type ReminderSource } from './store';

export function LaylPrivatePanel({ locale }: { locale: 'ar' | 'en' }) {
  const { user } = useAuthState();
  const [open, setOpen] = useState(false);
  const en = locale === 'en';
  return <section className="rounded-xl border px-4 py-3">
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="font-semibold underline underline-offset-4">
      {en ? 'My notes, reminders and agreements' : 'ملاحظاتي وتذكيراتي واتفاقاتي'}
    </button>
    {open && (user ? <ItemList key={user.id} userId={user.id} en={en} /> : <p className="mt-2 text-sm">
      {user === undefined ? (en ? 'Checking sign-in…' : 'جارٍ التحقق من تسجيل الدخول…') : <LocaleLink href="/auth/login">
        {en ? 'Sign in to save private items.' : 'سجّل الدخول لحفظ عناصر خاصة بك.'}
      </LocaleLink>}
    </p>)}
  </section>;
}

function ItemList({ userId, en }: { userId: string; en: boolean }) {
  const [rows, setRows] = useState<PrivateItem[] | null>(null);
  const [kind, setKind] = useState<ItemKind>('note');
  const [body, setBody] = useState('');
  const [hideNote, setHideNote] = useState(false);
  const [source, setSource] = useState<ReminderSource>('wird');
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const label = { note: en ? 'Note' : 'ملاحظة', reminder: en ? 'Reminder' : 'تذكير', agreement: en ? 'Agreement' : 'اتفاق' };
  const sources = { wird: en ? 'Quran wird' : 'الورد', prayer: en ? 'Prayer times' : 'مواقيت الصلاة', dhikr: en ? 'Dhikr' : 'الأذكار', salawat: en ? 'Salawat' : 'الصلاة على النبي' };
  const origins = {
    user_written: en ? 'Written by you' : 'كتبتها بنفسك',
    user_confirmed: en ? 'Confirmed by you' : 'أكدته بنفسك',
    user_linked: en ? 'Linked by you to a site practice' : 'ربطته بنفسك بنشاط على الموقع',
  };
  useEffect(() => {
    let live = true;
    void listPrivateItems(userId, page).then(items => { if (live) setRows(items); }).catch(() => {
      if (live) setError(en ? 'Could not load your items.' : 'تعذّر عرض العناصر.');
    });
    return () => { live = false; };
  }, [userId, page, revision, en]);
  async function change(operation: () => Promise<void>, resetPage = false) {
    setBusy(true); setError('');
    try {
      await operation();
      setRows(null);
      if (resetPage || (page > 0 && rows?.length === 1)) setPage(resetPage ? 0 : page - 1);
      setRevision(x => x + 1);
      window.dispatchEvent(new Event(ITEMS_CHANGED));
    } catch {
      setError(en ? 'Could not save the change. Try again.' : 'تعذّر حفظ التغيير. حاول مرة أخرى.');
    } finally { setBusy(false); }
  }
  return <div className="mt-3 space-y-4 text-sm">
    <form className="space-y-2" onSubmit={event => {
      event.preventDefault();
      void change(async () => {
        await savePrivateItem(userId, { kind, body, reminder_source: kind === 'reminder' ? source : null, show_on_page: kind === 'note' && !hideNote });
        setBody('');
        setHideNote(false);
      }, true);
    }}>
      <label className="block">{en ? 'Type' : 'النوع'}{' '}
        <select value={kind} onChange={e => setKind(e.target.value as ItemKind)}>
          {Object.entries(label).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      </label>
      {kind === 'reminder' && <><label className="block">{en ? 'Related practice' : 'النشاط المرتبط'}{' '}
        <select value={source} onChange={e => setSource(e.target.value as ReminderSource)}>
          {REMINDER_SOURCES.map(value => <option key={value} value={value}>{sources[value]}</option>)}
        </select>
      </label><p>{en ? 'This saves a reminder here. To manage notifications, open settings.' : 'يُحفظ التذكير هنا. لإدارة الإشعارات، افتح الإعدادات.'}{' '}<LocaleLink href="/settings" className="underline">{en ? 'Settings' : 'الإعدادات'}</LocaleLink></p></>}
      <label className="block">{kind === 'agreement' ? (en ? 'What did you agree to do?' : 'اتفقت على عمل إيه؟') : (en ? 'Text' : 'النص')}
        <textarea value={body} onChange={e => setBody(e.target.value)} required maxLength={500} className="mt-1 block w-full rounded border px-2 py-1" />
      </label>
      {kind === 'note' && <label className="block">
        <input type="checkbox" checked={hideNote} onChange={e => setHideNote(e.target.checked)} />{' '}
        {en ? 'Keep this note inside the companion (otherwise it can appear next to Layl).' : 'خلي الملاحظة داخل الرفيق فقط (وإلا ممكن تظهر بجانب ليل).'}
      </label>}
      <button disabled={busy || !body.trim()} className="rounded border px-3 py-1 disabled:opacity-50" type="submit">
        {kind === 'agreement' ? (en ? 'Confirm and save my agreement' : 'أؤكد وأحفظ اتفاقي') : (en ? 'Save' : 'حفظ')}
      </button>
    </form>
    {error && <p role="alert">{error}</p>}
    {rows?.length === 0 && <p>{en ? 'No items saved.' : 'لا توجد عناصر محفوظة.'}</p>}
    {rows === null && !error && <p role="status">{en ? 'Loading…' : 'جارٍ التحميل…'}</p>}
    <ul className="space-y-2">{rows?.slice(0, PAGE_SIZE).map(item => <li key={item.id} className="rounded border px-3 py-2">
      <p className="font-semibold">{label[item.kind]} · {origins[item.origin]}{item.reminder_source && ` · ${sources[item.reminder_source]}`}</p>
      <p dir="auto" className="whitespace-pre-wrap break-words">{item.body}</p>
      {item.kind === 'note' && <button type="button" disabled={busy} className="me-4 min-h-11 underline" onClick={() => void change(() => setNoteVisibility(userId, item.id, !item.show_on_page))}>
        {item.show_on_page ? (en ? 'Hide from pages' : 'إخفاء من الصفحات') : (en ? 'Allow on pages' : 'السماح بالعرض في الصفحات')}
      </button>}
      <button type="button" disabled={busy} className="min-h-11 underline underline-offset-4" onClick={() => {
        if (window.confirm(en ? 'Delete this saved item?' : 'تحذف هذا العنصر المحفوظ؟')) void change(() => deletePrivateItem(userId, item.id));
      }}>{en ? 'Delete' : 'حذف'}</button>
    </li>)}</ul>
    <div className="flex gap-4">
      {page > 0 && <button type="button" disabled={busy} onClick={() => { setRows(null); setError(''); setPage(page - 1); }}>{en ? 'Newer' : 'الأحدث'}</button>}
      {(rows?.length ?? 0) > PAGE_SIZE && <button type="button" disabled={busy} onClick={() => { setRows(null); setError(''); setPage(page + 1); }}>{en ? 'Older' : 'الأقدم'}</button>}
    </div>
  </div>;
}
