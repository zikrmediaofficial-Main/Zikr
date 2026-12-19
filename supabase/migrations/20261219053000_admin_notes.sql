-- الملاحظات: ملاحظة داخلية على فيلم أو منشور أو عنصر محتوى.
--
-- لماذا جدول جديد: لا يوجد في القاعدة أي جدول ملاحظات، والبديلان القريبان ليسا هي:
-- التذكيرات (public.reminders) تخص المستخدم وتحمل جدوله، وسجل التدقيق
-- (public.admin_audit_events) يسجّل فعلًا وقع ولا يحمل حالة «لم يُنجز بعد».
-- الملاحظة هي العمل المعلّق: كاتب ووقت ونص وحالة مفتوحة أو محلولة.
--
-- من يقرأها: لوحة الإدارة عبر مفتاح الخدمة فقط. RLS مفعّل بلا أي سياسة، فلا
-- يستطيع anon ولا مستخدم مسجّل قراءتها أو كتابتها؛ الوصول يمرّ بالخادم الذي
-- يتحقق من الصلاحية ويسجّل الحدث في admin_audit_events.

create table if not exists public.admin_notes (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('content', 'video', 'post', 'other')),
  entity_id text not null check (char_length(btrim(entity_id)) between 1 and 200),
  entity_label text,
  body text not null check (char_length(btrim(body)) between 4 and 2000),
  author_user_id uuid references auth.users(id) on delete set null,
  author_label text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by_user_id uuid references auth.users(id) on delete set null,
  resolved_label text
);

-- القراءة الغالبة: ملاحظات عنصر واحد المفتوحة، وكل المفتوحة في اللوحة.
create index if not exists admin_notes_entity_open_idx
  on public.admin_notes (entity_type, entity_id, created_at desc)
  where resolved_at is null;

create index if not exists admin_notes_open_idx
  on public.admin_notes (created_at desc)
  where resolved_at is null;

alter table public.admin_notes enable row level security;

comment on table public.admin_notes is
  'ملاحظات داخلية على عناصر الإدارة. تُقرأ وتُكتب من الخادم فقط؛ RLS بلا سياسات.';
comment on column public.admin_notes.entity_type is
  'نوع العنصر: content أو video أو post أو other.';
comment on column public.admin_notes.resolved_at is
  'وقت الإغلاق. NULL يعني مفتوحة، وهي الحالة التي تظهر في صفحة الملاحظات.';
