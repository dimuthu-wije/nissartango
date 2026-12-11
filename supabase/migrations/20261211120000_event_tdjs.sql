-- Who plays the music: `events.tdjs`, a text[] beside `teachers`.
--
-- WHY A COLUMN AND NOT THE TITLE. The dance style is deliberately not a column
-- and the level is deliberately not one either, both for the same stated
-- reason: a field earns its keep once something READS it. This one is read --
-- the agenda row prints it under the title where the organizer's name used to
-- be, and the event page prints it under the date as "tDJ(s) : …". A name
-- buried in a title cannot be put in a specific place on a specific line.
--
-- SHAPED EXACTLY LIKE `teachers`, on purpose: text[], not null, default '{}',
-- free text, no CHECK on the values and NO LENGTH BOUND. `payment_methods`
-- has a bound and this does not, which is not an oversight -- that column is
-- written from checkboxes over a closed list of four, while these are human
-- names typed by hand, like the teachers'. Two sibling columns holding the
-- same kind of thing under different rules would be the smell; if a runaway
-- array ever justifies a bound, BOTH should get one in the same migration.
--
-- EMPTY MEANS NOT SAID, and the templates render nothing at all rather than a
-- label with a dash after it. Decided 2026-12-11: most events have no tDJ --
-- only a milonga or a soirée does -- so the empty case is the common one and
-- must cost no pixels.
--
-- NOT ADDED TO ANY CONSTRAINT, not even a containment one. A tDJ list is not
-- an enum and never will be: this coast's DJs are people, and a closed list
-- would need a migration per newcomer.
--
-- THE CHECKSUM WILL MOVE ONCE, and no content will have changed. A column
-- appended to `events_public` changes the md5 of each row's text, which is
-- what `content_checksum` digests -- so the poller sees the digest move with
-- the counts unchanged and rebuilds within ten minutes. That is gotcha 9's
-- documented signature, and it is expected here rather than a fault.
--
-- DEPLOYMENT ORDER: migration first, editor second. This ADDS a column and
-- takes nothing away, so a deployed editor that does not offer the field yet
-- simply never writes it and the default covers every existing row. The
-- opposite order -- a form posting `tdjs` at a database that has no such
-- column -- is a PGRST204 on the first save. Compare 20261210120000, which
-- removed a possibility and therefore had to go editor-first.

alter table public.events
  add column tdjs text[] not null default '{}';

comment on column public.events.tdjs is
  'The tDJ(s) playing, as free-text names, in the order to print them. Empty means the organizer did not say, NOT that there is no music.';

-- ---------------------------------------------------------------------------
-- The view the build reads.
--
-- `create or replace view` keeps the existing grants and the deliberate
-- `security_invoker = false`, and permits APPENDING a column but not
-- reordering -- so the list below is 20261001150000's, verbatim, with `tdjs`
-- at the end. Do not tidy the order.
--
-- The `revoke all` that 20261001140000 had to add is NOT needed here and must
-- not be removed from there: it was required because that migration DROPPED
-- and recreated the view, and a newly created object in `public` picks up
-- Supabase's default ALL grant to anon. `create or replace` creates nothing,
-- so the grants in place are the ones that stay.
-- ---------------------------------------------------------------------------
create or replace view public.events_public as
  select id, slug, title,
         starts_at, duration_minutes, timezone,
         recurrence, recurrence_end,
         location_name, location_address, location_postal_code, city,
         organizer_id, teachers,
         price_full, price_member, price_note,
         signup_url, image_path, body,
         cancelled_at, cancellation_note,
         created_at, updated_at,
         legacy_slugs,
         payment_methods,
         formats,
         extra_dates,
         tdjs
    from public.events
   where status = 'approved';

-- Writable by an editor, like every other content column. A second
-- `grant insert/update (...)` ADDS columns rather than replacing the set, so
-- this appends to 20260828190100's list. The column-level grants ARE the
-- whitelist in this schema: without this line the field exists, the form
-- posts it, and the save fails with a permission error naming the table.
grant insert (tdjs), update (tdjs)
  on public.events to authenticated;

-- ---------------------------------------------------------------------------
-- The review trigger has to be told, or editing the tDJs of a published event
-- will NOT put it back in the moderation queue.
--
-- This is the trap `payment_methods` fell into: added 2026-09-30, and nobody
-- noticed until 2026-10-01 that it was missing from this comparison, so
-- changing how an event may be paid for did not flag it for review. The
-- comparison is BY COLUMN NAME in plpgsql -- there is no "all content
-- columns" to write -- which is also why dropping `type` once left this
-- function raising `record "new" has no field "type"`.
--
-- The body below is 20261001150000's, verbatim, with new.tdjs / old.tdjs
-- added beside teachers in both tuples. 24 columns each side now; they must
-- stay the same length and in the same order, or the comparison is between
-- two different things.
--
-- IT STAYS `security invoker`, and that is deliberate. 20261208120000 made
-- `event_exceptions_flag_parent` DEFINER because it issues a real UPDATE
-- against ANOTHER table and so is privilege-checked as the caller, who is
-- refused `needs_review` on purpose. This one only assigns to NEW in a BEFORE
-- trigger, which is not a statement and carries no privilege check at all.
-- The two look alike in a diff and are governed by different rules; do not
-- "fix" this one by analogy.
-- ---------------------------------------------------------------------------
create or replace function public.events_flag_review()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  content_changed boolean;
begin
  content_changed :=
    (new.title, new.formats, new.starts_at, new.duration_minutes, new.timezone,
     new.recurrence, new.recurrence_end, new.extra_dates,
     new.location_name, new.location_address, new.location_postal_code, new.city,
     new.organizer_id, new.teachers, new.tdjs,
     new.price_full, new.price_member, new.price_note, new.payment_methods,
     new.signup_url, new.image_path, new.body,
     new.cancelled_at, new.cancellation_note)
    is distinct from
    (old.title, old.formats, old.starts_at, old.duration_minutes, old.timezone,
     old.recurrence, old.recurrence_end, old.extra_dates,
     old.location_name, old.location_address, old.location_postal_code, old.city,
     old.organizer_id, old.teachers, old.tdjs,
     old.price_full, old.price_member, old.price_note, old.payment_methods,
     old.signup_url, old.image_path, old.body,
     old.cancelled_at, old.cancellation_note);

  -- Editing a rejected event RESUBMITS it. Without this, an editor reworks a
  -- rejected event and it sits in limbo forever: not live, not in your queue.
  -- review_note is deliberately kept -- "rejected because X, then changed" is
  -- exactly the context you want when it comes back around.
  if old.status = 'rejected' and new.status = 'rejected' and content_changed then
    new.status := 'pending';
    new.needs_review := false;
    return new;
  end if;

  if new.status is distinct from old.status then
    new.needs_review := false;                  -- somebody just ruled on it
  elsif old.status = 'approved' and content_changed then
    -- Live, and changed under you. Cancelling counts: cancelled_at is in the
    -- content tuple above, so a cancellation reaches your queue like any other
    -- edit to a published event -- it is the one you most want to see.
    new.needs_review := true;
  end if;

  return new;
end;
$$;

notify pgrst, 'reload schema';
