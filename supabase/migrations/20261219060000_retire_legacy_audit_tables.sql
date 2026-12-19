-- سجل تدقيق واحد.
--
-- كانت القاعدة تحمل ثلاثة جداول تدقيق: admin_actions_audit (أغسطس)،
-- admin_audit_log (سبتمبر)، وadmin_audit_events (سبتمبر، الأحدث). الكود لا يقرأ
-- ولا يكتب إلا في admin_audit_events: أربعة عشر ملفًا تشير إليه، والجدولان
-- الآخران لا يظهران إلا في سكربتات التحقق، وقد صُنِّفا هناك كجداول متقاعدة.
--
-- فالتوحيد هنا ليس حذفًا للمعلومات: ننسخ ما في الجدولين إلى السجل الواحد أولًا،
-- مع الاحتفاظ بأصل كل صف في metadata (legacy_table وlegacy_id)، ثم نُعيد تسميتهما
-- إلى *_retired_20260107 بدل إسقاطهما. الإسقاط سطر واحد لاحقًا بعد أن يؤكد
-- التشغيل أنهما لا يُقرآن؛ أما النسخ فلا رجعة فيه لو أخطأ، ولهذا يأتي أولًا.
--
-- النسخ متكرر الآمان: كل صف يُنسخ فقط إن لم يكن قد نُسخ من قبل، بمقارنة
-- (legacy_table, legacy_id) في metadata.

do $$
begin
  -- 1) admin_audit_log: admin_id/user_id، وentity_type/entity_id، وdetails/meta
  if to_regclass('public.admin_audit_log') is not null then
    insert into public.admin_audit_events (
      actor_user_id, action, resource_type, resource_id, outcome, metadata, created_at
    )
    select
      coalesce(l.admin_id, l.user_id),
      left(btrim(l.action), 120),
      l.entity_type,
      l.entity_id,
      'success',
      jsonb_build_object(
        'legacy_table', 'admin_audit_log',
        'legacy_id', l.id::text,
        'details', l.details,
        'meta', l.meta
      ),
      l.created_at
    from public.admin_audit_log l
    where not exists (
      select 1
      from public.admin_audit_events e
      where e.metadata->>'legacy_table' = 'admin_audit_log'
        and e.metadata->>'legacy_id' = l.id::text
    );

    alter table public.admin_audit_log rename to admin_audit_log_retired_20260107;
  end if;

  -- 2) admin_actions_audit: user_id وaction وmeta فقط
  if to_regclass('public.admin_actions_audit') is not null then
    insert into public.admin_audit_events (
      actor_user_id, action, resource_type, resource_id, outcome, metadata, created_at
    )
    select
      a.user_id,
      left(btrim(a.action), 120),
      'legacy.admin_actions_audit',
      a.id::text,
      'success',
      jsonb_build_object(
        'legacy_table', 'admin_actions_audit',
        'legacy_id', a.id::text,
        'meta', a.meta
      ),
      a.created_at
    from public.admin_actions_audit a
    where not exists (
      select 1
      from public.admin_audit_events e
      where e.metadata->>'legacy_table' = 'admin_actions_audit'
        and e.metadata->>'legacy_id' = a.id::text
    );

    alter table public.admin_actions_audit rename to admin_actions_audit_retired_20260107;
  end if;
end $$;

comment on table public.admin_audit_events is
  'السجل الوحيد لأفعال الإدارة والملاحظات. الجدولان القديمان admin_audit_log وadmin_actions_audit نُسخا إليه وأُعيدت تسميتهما *_retired_20260107.';
