const KINDS = ['note', 'reminder', 'agreement'] as const;
export const REMINDER_SOURCES = ['wird', 'prayer', 'dhikr', 'salawat'] as const;
export type ItemKind = typeof KINDS[number];
export type ReminderSource = typeof REMINDER_SOURCES[number];
export type ItemInput = { kind: ItemKind; body: string; reminder_source: ReminderSource | null; show_on_page: boolean };
export type PrivateItem = ItemInput & { id: string; created_at: string; origin: 'user_confirmed' | 'user_linked' | 'user_written' };
const COLUMNS = 'id,kind,body,reminder_source,created_at,origin,show_on_page';
export const PAGE_SIZE = 20;

export function parseItem(input: unknown): ItemInput | null {
  if (!input || typeof input !== 'object') return null;
  const { kind, body, reminder_source, show_on_page } = input as Partial<ItemInput>;
  if (!kind || !KINDS.includes(kind) || typeof body !== 'string') return null;
  const value = body.trim();
  if (!value || [...value].length > 500) return null;
  if (kind === 'reminder') {
    if (!reminder_source || !REMINDER_SOURCES.includes(reminder_source)) return null;
    return { kind, body: value, reminder_source, show_on_page: false };
  }
  if (reminder_source != null) return null;
  return { kind, body: value, reminder_source: null, show_on_page: kind === 'note' && show_on_page === true };
}

async function client() {
  const { createClient } = await import('@/lib/supabase/client');
  return createClient();
}

export async function listPrivateItems(userId: string, page: number): Promise<PrivateItem[]> {
  const start = page * PAGE_SIZE;
  const sb = await client();
  const { data, error } = await sb.from('companion_private_items').select(COLUMNS)
    .eq('user_id', userId).order('created_at', { ascending: false }).order('id', { ascending: false })
    .range(start, start + PAGE_SIZE);
  if (error) throw new Error('Could not read companion items');
  return (data ?? []) as PrivateItem[];
}

export async function savePrivateItem(userId: string, input: unknown): Promise<void> {
  const item = parseItem(input);
  if (!item) throw new Error('Invalid companion item');
  const sb = await client();
  const { data, error } = await sb.auth.getUser();
  if (error || data.user?.id !== userId) throw new Error('Account changed');
  // Owner is set by the database, never supplied in the request.
  const result = await sb.from('companion_private_items').insert(item);
  if (result.error) throw new Error('Could not save companion item');
}

export async function deletePrivateItem(userId: string, id: string): Promise<void> {
  const sb = await client();
  const { data, error } = await sb.from('companion_private_items').delete().eq('id', id).eq('user_id', userId).select('id');
  if (error || data?.length !== 1) throw new Error('Could not delete companion item');
}

export const ITEMS_CHANGED = 'zikr:companion-items-changed';
export async function readShelf(userId: string) {
  const sb = await client();
  const { data, error } = await sb.from('companion_private_items').select('id,body')
    .eq('user_id', userId).eq('kind', 'note').eq('show_on_page', true)
    .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(12);
  if (error) throw new Error('Could not load companion notes');
  return (data ?? []) as { id: string; body: string }[];
}

export async function setNoteVisibility(userId: string, id: string, show: boolean): Promise<void> {
  const sb = await client();
  const { data, error } = await sb.from('companion_private_items').update({ show_on_page: show })
    .eq('id', id).eq('user_id', userId).eq('kind', 'note').select('id');
  if (error || data?.length !== 1) throw new Error('Could not change note visibility');
}

export async function readReplyNote(userId: string, id: string): Promise<string | undefined> {
  const sb = await client();
  const { data, error } = await sb.from('companion_private_items').select('body')
    .eq('user_id', userId).eq('id', id).eq('kind', 'note').maybeSingle();
  if (error) throw new Error('Could not load note');
  return data?.body;
}
