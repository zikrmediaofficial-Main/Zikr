-- The reader roles exist in the application and cannot be assigned in the database.
--
-- `admin_role_assignments.role` has had a CHECK listing nine roles since 2026-09-11. The
-- application's list (src/lib/access/admin-permissions.ts, ADMIN_ROLE_PERMISSIONS) has carried
-- `video_reader` for longer than that and gained `panel_reader` on 2026-12-21. The two lists were
-- never reconciled, so assigning either role fails with 23514 on a constraint nobody would think to
-- look at: the panel offers the role in its dropdown, the action validates it against
-- ADMIN_ROLE_PERMISSIONS, which has it, and the write is refused one layer lower. The failure looks
-- like a bad role name, which sends the reader to the code, where the role is correct.
--
-- Widened rather than turned into an enum: the application owns the list, and the database's job is
-- to refuse a role the application does not have. Narrowing stays possible by editing this
-- constraint in the same commit that removes a role from the code - which is what
-- scripts/tests/admin-db-roles-match-code.test.ts now requires, so the next role added to the code
-- cannot reach production without this file changing too.
alter table public.admin_role_assignments
  drop constraint if exists admin_role_assignments_role_check;

alter table public.admin_role_assignments
  add constraint admin_role_assignments_role_check
  check (
    role in (
      'super_admin',
      'content_manager',
      'editor',
      'video_manager',
      'video_reader',
      'panel_reader',
      'social_manager',
      'moderator',
      'seo_manager',
      'analyst',
      'support'
    )
  );
