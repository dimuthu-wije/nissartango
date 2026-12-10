-- ============================================================================
-- rls_tests.sql -- stage 2 proofs, in-database.
--
-- Every assertion runs as a real role with a real auth.uid(), the way
-- PostgREST arrives: `set role authenticated` plus a JWT subject.
-- scripts/prove-rls.sh proves the same things over HTTP;
-- supabase/tests/grants_check.sql is the read-only half you can run against
-- a hosted project.
-- ============================================================================
\set ON_ERROR_STOP on
\pset pager off

-- ============================================================================
-- Stage 2 proofs, in-database. Every assertion runs as a real role with a real
-- auth.uid(), the same way PostgREST arrives: `set role authenticated` plus a
-- JWT subject. scripts/prove-rls.sh then proves the same things over HTTP.
-- ============================================================================

create or replace function must_fail(label text, stmt text) returns void
language plpgsql as $$
begin
  execute stmt;
  raise exception 'FAIL: % -- statement unexpectedly succeeded', label;
exception when others then
  if sqlerrm like 'FAIL:%' then raise; end if;
  raise notice 'ok   %  -> refused: %', rpad(label, 46), left(sqlerrm, 60);
end $$;

create or replace function check_eq(label text, got text, want text) returns void
language plpgsql as $$
begin
  if got is distinct from want then
    raise exception 'FAIL: % -- got %, want %', label, quote_nullable(got), quote_nullable(want);
  end if;
  raise notice 'ok   %  -> %', rpad(label, 46), coalesce(got, 'NULL');
end $$;

-- must_fail only proves something was refused. Where a permission error could
-- masquerade as the rule under test, assert the SQLSTATE -- not the message,
-- which is English prose today and may be French tomorrow.
create or replace function must_fail_code(label text, stmt text, want text) returns void
language plpgsql as $$
declare
  got text;
begin
  execute stmt;
  raise exception 'FAIL: % -- statement unexpectedly succeeded', label;
exception when others then
  got := sqlstate;
  if sqlerrm like 'FAIL:%' then raise; end if;
  if got <> want then
    raise exception 'FAIL: % -- refused with % (%), expected %',
      label, got, left(sqlerrm, 60), want;
  end if;
  raise notice 'ok   %  -> % : %', rpad(label, 40), got, left(sqlerrm, 46);
end $$;

-- how many rows a write actually touched, under the caller's policies
create or replace function touched(stmt text) returns text
language plpgsql as $$
declare n integer;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n::text;
end $$;

-- === fixtures (as postgres) ================================================
insert into auth.users (id, email) values
  ('a11ce000-0000-0000-0000-000000000001', 'alice@example.org'),   -- owner, org A
  ('b0b00000-0000-0000-0000-000000000002', 'bob@example.org'),     -- editor, org A
  ('ca401000-0000-0000-0000-000000000003', 'carol@example.org'),   -- owner, org B
  ('da5e0000-0000-0000-0000-000000000004', 'dave@example.org');    -- admin

insert into public.organizers (id, name, slug, email, phone) values
  ('0a000000-0000-0000-0000-0000000000aa', 'Nissartango', 'nissartango',
   'contact@nissartango.fr', '+33 6 12 34 56 78'),
  ('0b000000-0000-0000-0000-0000000000bb', 'Rosa Gervasi', 'rosa-gervasi',
   'rosa@example.org', '+33 6 98 76 54 32');

insert into public.organizer_members (organizer_id, user_id, role) values
  ('0a000000-0000-0000-0000-0000000000aa', 'a11ce000-0000-0000-0000-000000000001', 'owner'),
  ('0a000000-0000-0000-0000-0000000000aa', 'b0b00000-0000-0000-0000-000000000002', 'editor'),
  ('0b000000-0000-0000-0000-0000000000bb', 'ca401000-0000-0000-0000-000000000003', 'owner');

insert into public.user_roles (user_id, role) values
  ('da5e0000-0000-0000-0000-000000000004', 'admin');

insert into public.events (id, title, formats, starts_at, organizer_id, status, created_by) values
  ('e0000000-0000-0000-0000-00000000000a', 'Milonga de la Casita', array['milonga'],
   timestamptz '2026-09-10 21:00+02', '0a000000-0000-0000-0000-0000000000aa', 'approved',
   'a11ce000-0000-0000-0000-000000000001'),
  ('e0000000-0000-0000-0000-00000000000b', 'Practica secrète', array['practica'],
   timestamptz '2026-09-11 20:00+02', '0a000000-0000-0000-0000-0000000000aa', 'pending',
   'b0b00000-0000-0000-0000-000000000002'),
  ('e0000000-0000-0000-0000-00000000000c', 'Stage Rosa', array['stage'],
   timestamptz '2026-09-12 14:00+02', '0b000000-0000-0000-0000-0000000000bb', 'approved',
   'ca401000-0000-0000-0000-000000000003'),
  ('e0000000-0000-0000-0000-00000000000d', 'Stage Rosa (brouillon)', array['stage'],
   timestamptz '2026-09-19 14:00+02', '0b000000-0000-0000-0000-0000000000bb', 'pending',
   'ca401000-0000-0000-0000-000000000003');

insert into public.event_exceptions (event_id, occurrence_date, note) values
  ('e0000000-0000-0000-0000-00000000000a', date '2026-08-15', 'Pas de milonga (Assomption)');

insert into storage.objects (bucket_id, name, owner) values
  ('event-images', '0a000000-0000-0000-0000-0000000000aa/e0000000-0000-0000-0000-00000000000a/affiche.jpg',
   'a11ce000-0000-0000-0000-000000000001');

\echo ''
\echo '--- as anon (the public site, and anyone with the anon key) ---'
set role anon;

select must_fail('anon cannot read the events table',
  $$select * from public.events$$);
select must_fail('anon cannot read the organizers table',
  $$select * from public.organizers$$);
select must_fail('anon cannot read organizer_members',
  $$select * from public.organizer_members$$);
select must_fail('anon cannot read user_roles',
  $$select * from public.user_roles$$);
select must_fail('anon cannot call is_admin()',
  $$select public.is_admin()$$);

select check_eq('anon sees approved events in the view',
  (select string_agg(title, ', ' order by title) from public.events_public),
  'Milonga de la Casita, Stage Rosa');
select check_eq('...and pending events are simply absent',
  (select count(*)::text from public.events_public where title like '%secrète%'), '0');

select must_fail('the phone column does not exist for anon',
  $$select phone from public.organizers_public$$);
select must_fail('nor does email',
  $$select email from public.organizers_public$$);
select check_eq('anon sees public organizer columns',
  (select string_agg(name || '/' || slug, ', ' order by name) from public.organizers_public),
  'Nissartango/nissartango, Rosa Gervasi/rosa-gervasi');

select check_eq('anon sees exceptions of published events only',
  (select count(*)::text from public.event_exceptions_public), '1');

-- the auto-updatable-view trap
select must_fail('anon cannot write through events_public',
  $$insert into public.events_public (slug, title, formats, starts_at, organizer_id)
    values ('x','X',array['milonga'], now(), '0a000000-0000-0000-0000-0000000000aa')$$);
select must_fail('anon cannot write through organizers_public',
  $$update public.organizers_public set name = 'pwned'$$);

select check_eq('anon may read image objects (build-time download)',
  (select count(*)::text from storage.objects where bucket_id = 'event-images'), '1');
select must_fail('anon cannot upload',
  $$insert into storage.objects (bucket_id, name) values ('event-images','x/y/z.jpg')$$);

reset role;

\echo ''
\echo '--- as bob, editor of Nissartango ---'
set role authenticated;
set request.jwt.claim.sub = 'b0b00000-0000-0000-0000-000000000002';

select check_eq('an editor sees only their organizer''s events',
  (select string_agg(title, ', ' order by title) from public.events),
  'Milonga de la Casita, Practica secrète');
select check_eq('including their own pending one',
  (select status::text from public.events where title = 'Practica secrète'), 'pending');
select check_eq('another organizer''s pending event is invisible',
  (select count(*)::text from public.events where title like 'Stage Rosa%'), '0');

select check_eq('editing own event works',
  touched($$update public.events set body = 'Ambiance milonguera.'
             where id = 'e0000000-0000-0000-0000-00000000000a'$$), '1');
select must_fail('an editor cannot touch status at all',
  $$update public.events set status = 'approved'
     where id = 'e0000000-0000-0000-0000-00000000000b'$$);
select must_fail('nor needs_review',
  $$update public.events set needs_review = false
     where id = 'e0000000-0000-0000-0000-00000000000a'$$);
select must_fail('nor review_note',
  $$update public.events set review_note = 'approuvé stp'
     where id = 'e0000000-0000-0000-0000-00000000000b'$$);
select must_fail('nor the slug',
  $$update public.events set slug = 'joli-slug'
     where id = 'e0000000-0000-0000-0000-00000000000b'$$);

select check_eq('an editor may cancel their own live event',
  touched($$update public.events
               set cancelled_at = now(), cancellation_note = 'Salle fermée'
             where id = 'e0000000-0000-0000-0000-00000000000a'$$), '1');

select check_eq('another organizer''s event cannot be edited',
  touched($$update public.events set title = 'volé'
             where id = 'e0000000-0000-0000-0000-00000000000c'$$), '0');

select must_fail('an editor cannot self-publish on insert',
  $$insert into public.events (title, formats, starts_at, organizer_id, status)
    values ('Auto-publiée',array['milonga'], timestamptz '2026-10-01 20:00+02',
            '0a000000-0000-0000-0000-0000000000aa', 'approved')$$);
select must_fail('nor insert for an organizer they do not belong to',
  $$insert into public.events (title, formats, starts_at, organizer_id)
    values ('Chez Rosa',array['milonga'], timestamptz '2026-10-01 20:00+02',
            '0b000000-0000-0000-0000-0000000000bb')$$);

insert into public.events (title, formats, starts_at, organizer_id)
values ('Nouvelle milonga', array['milonga'], timestamptz '2026-10-01 19:00+02',
        '0a000000-0000-0000-0000-0000000000aa');
select check_eq('a legitimate insert lands as pending, owned by them',
  (select status::text || '/' || (created_by = 'b0b00000-0000-0000-0000-000000000002')::text
     from public.events where title = 'Nouvelle milonga'), 'pending/true');

select check_eq('an editor cannot delete a published event',
  touched($$delete from public.events where id = 'e0000000-0000-0000-0000-00000000000a'$$), '0');
select check_eq('but may delete their own draft',
  touched($$delete from public.events where title = 'Nouvelle milonga'$$), '1');

select must_fail('an editor cannot approve anything',
  $$select public.approve_event('e0000000-0000-0000-0000-00000000000b')$$);

select check_eq('reading organizer_members does not recurse',
  (select count(*)::text from public.organizer_members), '2');
select check_eq('an editor is not an owner: no member writes',
  touched($$delete from public.organizer_members
             where user_id = 'a11ce000-0000-0000-0000-000000000001'$$), '0');
select check_eq('an editor cannot see the other organizer at all',
  (select count(*)::text from public.organizers), '1');

select check_eq('the ownerless view obeys the caller, not the view owner',
  (select coalesce(string_agg(name, ', '), 'none') from public.organizers_without_owner),
  'none');

insert into storage.objects (bucket_id, name)
values ('event-images', '0a000000-0000-0000-0000-0000000000aa/e0000000-0000-0000-0000-00000000000b/flyer.jpg');
select must_fail('an editor cannot write into another organizer''s folder',
  $$insert into storage.objects (bucket_id, name)
    values ('event-images','0b000000-0000-0000-0000-0000000000bb/x/flyer.jpg')$$);
select must_fail('nor into a malformed path',
  $$insert into storage.objects (bucket_id, name)
    values ('event-images','pas-un-uuid/x/flyer.jpg')$$);

-- Why editor/public/api.js filters myOrganizers() by user_id rather than
-- leaving it to RLS. members_select is
--
--     using (user_id = auth.uid() or is_member(organizer_id) or is_admin())
--
-- so a member reads EVERY membership row of an organizer they belong to, not
-- only their own. An unfiltered select therefore returns one row per MEMBER,
-- and the editor offered the same organizer once per member -- each carrying
-- somebody else's role. Harmless while every organizer had one member; wrong
-- the day a second was added, which was 2026-10-03.
select check_eq('a member reads every membership row of their organizer',
  (select count(*)::text from public.organizer_members
    where organizer_id = '0a000000-0000-0000-0000-0000000000aa'), '2');
select check_eq('including rows that are not their own',
  (select count(*)::text from public.organizer_members
    where organizer_id = '0a000000-0000-0000-0000-0000000000aa'
      and user_id <> 'b0b00000-0000-0000-0000-000000000002'), '1');

-- === membership administration (20261003120000) ============================
-- Bob is an EDITOR of Nissartango, not an owner. Both functions check
-- is_owner/is_admin themselves, because SECURITY DEFINER runs as the function's
-- owner and RLS does not apply inside it -- the policies that protect the table
-- protect nothing here.
select must_fail_code('an editor cannot list members with their emails',
  $$select * from public.organizer_member_emails('0a000000-0000-0000-0000-0000000000aa')$$,
  '42501');
select must_fail_code('an editor cannot add a member',
  $$select public.add_organizer_member('0a000000-0000-0000-0000-0000000000aa','carol@example.org')$$,
  '42501');

reset role;
reset request.jwt.claim.sub;

\echo ''
\echo '--- as alice, OWNER of Nissartango ---'
set role authenticated;
set request.jwt.claim.sub = 'a11ce000-0000-0000-0000-000000000001';

select check_eq('an owner sees her members, with emails',
  (select string_agg(email, ', ' order by email)
     from public.organizer_member_emails('0a000000-0000-0000-0000-0000000000aa')),
  'alice@example.org, bob@example.org');

-- The whole point: a uuid is not something a person has, an email is.
select check_eq('an owner adds a member by email',
  (select role::text from public.add_organizer_member(
     '0a000000-0000-0000-0000-0000000000aa', 'carol@example.org')),
  'editor');
select check_eq('and carol is now a member',
  (select count(*)::text from public.organizer_members
    where organizer_id = '0a000000-0000-0000-0000-0000000000aa'
      and user_id = 'ca401000-0000-0000-0000-000000000003'), '1');

-- Idempotent, and that is also how a role is changed. "Add them again to
-- promote them" is a reasonable thing to try.
select check_eq('adding again changes the role instead of failing',
  (select role::text from public.add_organizer_member(
     '0a000000-0000-0000-0000-0000000000aa', 'carol@example.org', 'owner')),
  'owner');
select check_eq('still one row, not two',
  (select count(*)::text from public.organizer_members
    where organizer_id = '0a000000-0000-0000-0000-0000000000aa'
      and user_id = 'ca401000-0000-0000-0000-000000000003'), '1');

-- Case and whitespace: an email typed by a person has neither guarantee.
select check_eq('the address is matched case-insensitively and trimmed',
  (select user_id::text from public.add_organizer_member(
     '0a000000-0000-0000-0000-0000000000aa', '  CAROL@Example.ORG  ')),
  'ca401000-0000-0000-0000-000000000003');

-- The one failure the person on the other end can fix, so it gets its own code
-- for the editor to recognise and explain.
select must_fail_code('an address with no account raises NT006',
  $$select public.add_organizer_member('0a000000-0000-0000-0000-0000000000aa','nobody@example.org')$$,
  'NT006');

-- Being an owner of one organizer is not being an owner of another.
select must_fail_code('an owner cannot add to somebody else''s organizer',
  $$select public.add_organizer_member('0b000000-0000-0000-0000-0000000000bb','bob@example.org')$$,
  '42501');
select must_fail_code('nor list its members',
  $$select * from public.organizer_member_emails('0b000000-0000-0000-0000-0000000000bb')$$,
  '42501');

-- Removal deliberately has no function: the existing DELETE policy covers it
-- once the listing has given you the uid.
delete from public.organizer_members
 where organizer_id = '0a000000-0000-0000-0000-0000000000aa'
   and user_id = 'ca401000-0000-0000-0000-000000000003';
select check_eq('an owner removes a member through the existing policy',
  (select count(*)::text from public.organizer_members
    where organizer_id = '0a000000-0000-0000-0000-0000000000aa'), '2');

reset role;
reset request.jwt.claim.sub;

\echo ''
\echo '--- as carol, another organizer ---'
set role authenticated;
set request.jwt.claim.sub = 'ca401000-0000-0000-0000-000000000003';
select check_eq('carol sees only her own events',
  (select string_agg(title, ', ' order by title) from public.events),
  'Stage Rosa, Stage Rosa (brouillon)');
select check_eq('and only her own organizer row',
  (select string_agg(name, ',') from public.organizers), 'Rosa Gervasi');
select check_eq('nissartango''s phone is unreachable',
  (select count(*)::text from public.organizers
    where phone = '+33 6 12 34 56 78'), '0');
select must_fail_code('she cannot remove herself as the last owner',
  $$delete from public.organizer_members
     where organizer_id = '0b000000-0000-0000-0000-0000000000bb'$$,
  'NT001');
reset role;
reset request.jwt.claim.sub;

-- === deleting an account must not be blocked by its own membership =========
reset role;
reset request.jwt.claim.sub;

select check_eq('precondition: carol solely owns Rosa Gervasi',
  (select count(*)::text from public.organizer_members
    where organizer_id = '0b000000-0000-0000-0000-0000000000bb' and role = 'owner'), '1');

delete from auth.users where email = 'carol@example.org';
select check_eq('deleting the account succeeds',
  (select count(*)::text from auth.users where email = 'carol@example.org'), '0');
select check_eq('...and takes the membership with it',
  (select count(*)::text from public.organizer_members
    where organizer_id = '0b000000-0000-0000-0000-0000000000bb'), '0');
select check_eq('...leaving an ownerless organizer for an admin to reassign',
  (select name from public.organizers where id = '0b000000-0000-0000-0000-0000000000bb'),
  'Rosa Gervasi');
select check_eq('...and her events, which outlive her account',
  (select count(*)::text from public.events
    where organizer_id = '0b000000-0000-0000-0000-0000000000bb'), '2');
-- created_by is ON DELETE SET NULL, and nothing keys off it: ownership is by
-- organizer. Anything that assumed created_by was non-null would break here.
select check_eq('...with created_by nulled, not the row deleted',
  (select count(*)::text from public.events
    where organizer_id = '0b000000-0000-0000-0000-0000000000bb'
      and created_by is null), '2');
select check_eq('...and the approved one is still published',
  (select count(*)::text from public.events_public
    where organizer_id = '0b000000-0000-0000-0000-0000000000bb'), '1');

-- The state is recoverable only if somebody sees it.
select check_eq('the ownerless organizer surfaces for the admin queue',
  (select string_agg(name, ', ') from public.organizers_without_owner),
  'Rosa Gervasi');

-- reinstate her so the admin assertions below still have something to look at
insert into auth.users (id, email)
values ('ca401000-0000-0000-0000-000000000003', 'carol@example.org');
insert into public.organizer_members (organizer_id, user_id, role)
values ('0b000000-0000-0000-0000-0000000000bb', 'ca401000-0000-0000-0000-000000000003', 'owner');

-- === deleting an ORGANIZER must not be blocked by its own membership =======
--
-- The mirror of the block above, and it did not hold until 20261015120000.
-- The guard had an escape hatch for a deleted account and none for a deleted
-- organizer, so the CASCADE on organizer_members.organizer_id -- which exists
-- precisely to make this work -- raised NT001 instead. Found by trying to
-- delete a test organizer on 2026-10-15 and being refused.
--
-- ON A THROWAWAY ORGANIZER, not on Rosa Gervasi. A first version of this block
-- deleted her two events to get past the RESTRICT and put the organizer back
-- without them, which left the admin assertions below looking for four events
-- and finding two. A test that has to dismantle a fixture to exercise itself
-- should build its own.

insert into public.organizers (id, name, slug)
values ('0c000000-0000-0000-0000-0000000000cc', 'Éphémère', 'ephemere');
insert into public.organizer_members (organizer_id, user_id, role)
values ('0c000000-0000-0000-0000-0000000000cc', 'ca401000-0000-0000-0000-000000000003', 'owner');
insert into public.events (organizer_id, created_by, status, slug, title, formats,
                           starts_at, timezone, city)
values ('0c000000-0000-0000-0000-0000000000cc', 'ca401000-0000-0000-0000-000000000003',
        'approved', '2026-12-01-ephemere', 'Éphémère', array['milonga'],
        '2026-12-01T20:00:00Z', 'Europe/Paris', 'Nice');

select check_eq('precondition: the throwaway has one owner and one event',
  (select count(*)::text from public.organizer_members
    where organizer_id = '0c000000-0000-0000-0000-0000000000cc' and role = 'owner')
  || '/' ||
  (select count(*)::text from public.events
    where organizer_id = '0c000000-0000-0000-0000-0000000000cc'), '1/1');

-- RESTRICT bites before the trigger is ever reached. Asserted so a later
-- change cannot quietly relax it.
select must_fail('an organizer with events cannot be deleted',
  $$delete from public.organizers where id = '0c000000-0000-0000-0000-0000000000cc'$$);

delete from public.events where organizer_id = '0c000000-0000-0000-0000-0000000000cc';
delete from public.organizers where id = '0c000000-0000-0000-0000-0000000000cc';

select check_eq('with its events gone, the organizer deletes',
  (select count(*)::text from public.organizers
    where id = '0c000000-0000-0000-0000-0000000000cc'), '0');
select check_eq('...and its memberships cascade away rather than raising NT001',
  (select count(*)::text from public.organizer_members
    where organizer_id = '0c000000-0000-0000-0000-0000000000cc'), '0');
select check_eq('...while the owner''s account survives, untouched',
  (select count(*)::text from auth.users
    where id = 'ca401000-0000-0000-0000-000000000003'), '1');
select check_eq('...and Rosa Gervasi is undisturbed by any of it',
  (select count(*)::text from public.events
    where organizer_id = '0b000000-0000-0000-0000-0000000000bb'), '2');

\echo ''
\echo '--- as dave, admin ---'
set role authenticated;
set request.jwt.claim.sub = 'da5e0000-0000-0000-0000-000000000004';

select check_eq('an admin sees every event',
  (select count(*)::text from public.events), '4');
select must_fail('but still cannot set status by hand',
  $$update public.events set status = 'approved'
     where id = 'e0000000-0000-0000-0000-00000000000b'$$);

select check_eq('approve_event does it',
  (select status::text from public.approve_event('e0000000-0000-0000-0000-00000000000b')),
  'approved');
select must_fail('a rejection needs a reason',
  $$select public.reject_event('e0000000-0000-0000-0000-00000000000d', '')$$);
select check_eq('reject_event records one',
  (select status::text || '/' || review_note
     from public.reject_event('e0000000-0000-0000-0000-00000000000d', 'Doublon')),
  'rejected/Doublon');
select check_eq('mark_reviewed clears the queue flag',
  (select needs_review::text
     from public.mark_reviewed('e0000000-0000-0000-0000-00000000000a')), 'false');
select check_eq('an admin can read a private phone number',
  (select phone from public.organizers where slug = 'nissartango'), '+33 6 12 34 56 78');

reset role;
reset request.jwt.claim.sub;

\echo ''
\echo '--- cancelling ONE date, as an ordinary editor ---'
-- THE CASE THIS FILE WAS MISSING FOR THREE AND A HALF MONTHS.
--
-- Every other exception row here is inserted by the fixtures, i.e. as
-- postgres. Nothing ran that insert as `authenticated`, and so nothing
-- exercised t30_event_exceptions_flag_parent under a caller who is not the
-- table owner. It updates events.needs_review -- the very column that
-- must_fail('nor needs_review') in bob's section proves he cannot write --
-- so until 20261208120000 made the function SECURITY DEFINER, every insert
-- here died with `permission denied for table events`. Per-date
-- cancellation had never worked for anybody, admin included, and 150
-- in-database assertions stepped over it. So did the HTTP suite, which was
-- itself red and partly skipped at the time -- see AGENTS.md gotcha 12.
--
-- ORDER IS LOAD-BEARING, twice over:
--   * the parent must be APPROVED. The trigger's update is guarded by
--     status = 'approved', but a GRANT is checked at executor startup
--     regardless of what the WHERE matches -- so a pending parent would
--     fail identically today and prove nothing about the fix.
--   * this runs directly after the admin section, where mark_reviewed()
--     left needs_review = false on this event. That is what makes the
--     flag assertion below mean something instead of re-reading a flag the
--     fixtures had already set.
set role authenticated;
set request.jwt.claim.sub = 'b0b00000-0000-0000-0000-000000000002';  -- bob, editor org A

select check_eq('the parent starts approved and unflagged',
  (select status::text || '/' || needs_review::text from public.events
    where id = 'e0000000-0000-0000-0000-00000000000a'), 'approved/false');

select check_eq('an editor may cancel one date of their own live series',
  touched($$insert into public.event_exceptions (event_id, occurrence_date, note)
            values ('e0000000-0000-0000-0000-00000000000a', date '2026-09-24',
                    'Pas de milonga cette semaine')$$), '1');

select check_eq('...and the trigger flagged the parent for review',
  (select needs_review::text from public.events
    where id = 'e0000000-0000-0000-0000-00000000000a'), 'true');

-- The trigger is `after insert or update or delete`, so all three timings
-- went through the same wall. Correcting a mistyped date and withdrawing an
-- exception were just as broken as adding one.
select check_eq('...may correct it',
  touched($$update public.event_exceptions set occurrence_date = date '2026-09-25'
             where event_id = 'e0000000-0000-0000-0000-00000000000a'
               and occurrence_date = date '2026-09-24'$$), '1');

select check_eq('...and may withdraw it',
  touched($$delete from public.event_exceptions
             where event_id = 'e0000000-0000-0000-0000-00000000000a'
               and occurrence_date = date '2026-09-25'$$), '1');

-- DEFINER widens nothing. RLS on event_exceptions still answers through
-- is_event_member(), so bob reaches only his own organizer's events -- the
-- elevated privilege inside the trigger is not a door into somebody else's
-- series.
--
-- DELIBERATELY WEAK, and worth naming rather than dressing up: must_fail()
-- catches any error, and an RLS refusal and a missing grant are BOTH 42501,
-- so neither it nor must_fail_code() can say which layer turned this away.
-- It would have passed before 20261208120000 too -- for the wrong reason.
-- What rules the wrong reason out is the four positives above: they can only
-- pass if the grant wall is gone, and this one still refuses.
select must_fail('but not a date of another organizer''s series',
  $$insert into public.event_exceptions (event_id, occurrence_date, note)
    values ('e0000000-0000-0000-0000-00000000000c', date '2026-09-24',
            'volé')$$);

reset role;
reset request.jwt.claim.sub;

\echo ''
\echo '--- the helpers themselves, with negative controls ---'
-- These are the foundation the whole moderation layer stands on: the admin
-- policies are `using (is_admin())` and the organizer ones go through
-- is_owner()/is_member(). Until 2026-09-19 nothing in this file asserted what
-- they RETURN -- only that anon cannot call is_admin().
--
-- A production state made the gap concrete: user_roles and organizer_members
-- were both empty, so all three returned false for everyone, every admin policy
-- was unreachable, and the approval queue had nobody who could open it. The
-- schema was correct and the suite was green throughout. A test that never asks
-- cannot notice.
--
-- Every positive below is paired with a negative. A helper that returned true
-- for everybody would satisfy all the positives, which is precisely what the
-- pairing exists to catch.
--
-- CANONICAL SPELLING, measured 2026-09-19 with pg_get_functiondef against
-- eqcgeqzzuzcwrflwasjo rather than recalled:
--
--   auth.uid() = coalesce(
--     nullif(current_setting('request.jwt.claim.sub', true), ''),
--     (nullif(current_setting('request.jwt.claims',   true), '')::jsonb ->> 'sub')
--   )::uuid
--
-- Both spellings work, and the SINGULAR takes precedence when both are set.
-- This file uses the singular throughout; ad-hoc impersonation elsewhere has
-- used the plural JSON blob, and for setting a subject the two are equivalent.
-- The consequence worth knowing: because the singular wins, a block that sets
-- the plural while a stale singular is still in scope runs silently as the OLD
-- user. Every `reset request.jwt.claim.sub` here is load-bearing, not tidiness.

set role authenticated;

set request.jwt.claim.sub = 'da5e0000-0000-0000-0000-000000000004';  -- dave, admin
select check_eq('is_admin() true for an admin',
  public.is_admin()::text, 'true');
select check_eq('NEGATIVE: is_owner() false -- an admin owns nothing',
  public.is_owner('0a000000-0000-0000-0000-0000000000aa')::text, 'false');
reset request.jwt.claim.sub;

set request.jwt.claim.sub = 'a11ce000-0000-0000-0000-000000000001';  -- alice, owner org A
select check_eq('is_owner() true for the org she owns',
  public.is_owner('0a000000-0000-0000-0000-0000000000aa')::text, 'true');
select check_eq('NEGATIVE: is_owner() false for an org she does not own',
  public.is_owner('0b000000-0000-0000-0000-0000000000bb')::text, 'false');
select check_eq('NEGATIVE: is_admin() false for a mere owner',
  public.is_admin()::text, 'false');
reset request.jwt.claim.sub;

set request.jwt.claim.sub = 'b0b00000-0000-0000-0000-000000000002';  -- bob, editor org A
select check_eq('is_member() true for an editor',
  public.is_member('0a000000-0000-0000-0000-0000000000aa')::text, 'true');
select check_eq('NEGATIVE: is_owner() false -- an editor is not an owner',
  public.is_owner('0a000000-0000-0000-0000-0000000000aa')::text, 'false');
reset request.jwt.claim.sub;

-- The uid that belongs to nobody. This is the shape production was in before
-- the first admin existed, and the case every helper must answer false.
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000ff';
select check_eq('NEGATIVE: is_admin() false for an unknown uid',
  public.is_admin()::text, 'false');
select check_eq('NEGATIVE: is_owner() false for an unknown uid',
  public.is_owner('0a000000-0000-0000-0000-0000000000aa')::text, 'false');
select check_eq('NEGATIVE: is_member() false for an unknown uid',
  public.is_member('0a000000-0000-0000-0000-0000000000aa')::text, 'false');
select check_eq('NEGATIVE: a stranger sees no events at all',
  (select count(*)::text from public.events), '0');
reset request.jwt.claim.sub;

reset role;

\echo ''
\echo '--- the anon key still cannot see any of it ---'
set role anon;
select check_eq('the newly approved event is now public',
  (select count(*)::text from public.events_public where title = 'Practica secrète'), '1');
select check_eq('the rejected one is not',
  (select count(*)::text from public.events_public where title like '%brouillon%'), '0');
select must_fail('and review notes remain unreachable',
  $$select review_note from public.events_public$$);
reset role;

drop function must_fail(text, text);
drop function must_fail_code(text, text, text);
drop function check_eq(text, text, text);
drop function touched(text);

\echo ''
\echo 'ALL RLS TESTS PASSED'
