import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
try {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('test.user_id', true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon;
    insert into auth.users values ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');`);
  await db.exec(await readFile('supabase/migrations/20261216121000_companion_private_items.sql', 'utf8'));
  const a = '00000000-0000-0000-0000-000000000001';
  const b = '00000000-0000-0000-0000-000000000002';
  const login = id => db.exec(`reset role; set test.user_id = '${id}'; set role authenticated;`);
  await login(a);
  const { rows: [saved] } = await db.query("insert into companion_private_items(kind,body) values ('agreement','private') returning id, origin");
  assert.equal(saved.origin, 'user_confirmed');
  await assert.rejects(db.query("insert into companion_private_items(kind,body) values ('reminder','missing source')"), /check constraint/);
  await assert.rejects(db.query("insert into companion_private_items(kind,body,user_id) values ('note','false owner',$1)", [b]), /permission denied/);
  const { rows: [note] } = await db.query("insert into companion_private_items(kind,body,show_on_page) values ('note','self-authored',true) returning id,show_on_page");
  assert.equal(note.show_on_page, true);
  await assert.rejects(db.query('update companion_private_items set body=$1 where id=$2', ['changed', note.id]), /permission denied/);
  await login(b);
  assert.equal((await db.query('update companion_private_items set show_on_page=false where id=$1 returning id', [note.id])).rows.length, 0);
  assert.equal((await db.query('select id from companion_private_items')).rows.length, 0);
  assert.equal((await db.query('delete from companion_private_items where id=$1 returning id', [saved.id])).rows.length, 0);
  await db.exec('reset role; set role anon');
  await assert.rejects(db.query('select id from companion_private_items'), /permission denied/);
  await login(a);
  assert.equal((await db.query('update companion_private_items set show_on_page=false where id=$1 returning show_on_page', [note.id])).rows[0].show_on_page, false);
  assert.equal((await db.query('select body from companion_private_items where id=$1', [saved.id])).rows[0].body, 'private');
  assert.equal((await db.query('delete from companion_private_items where id=$1 returning id', [saved.id])).rows.length, 1);
} finally { await db.close(); }
console.log('Layl private storage: persistent rows, explicit origin, owner-only access and deletion.');
