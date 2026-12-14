-- ============================================================================
-- 20261214140000_exception_tdjs.sql
--
-- Who plays on ONE date of a series: `event_exceptions.tdjs`.
--
-- WHAT IT ANSWERS. `events.tdjs` is one value for a whole series, so a weekly
-- milonga with a guest DJ on 14 February could not say so. That is the most
-- common variation a milonga has, and until now the only place to put it was
-- the description, where nothing can read it and no template can place it.
--
-- EMPTY MEANS INHERIT, decided by the maintainer on 2026-12-14. A date with
-- no tdjs of its own shows the series' tDJ; a date with one REPLACES it, not
-- adds to it. There is deliberately NO way to say "nobody plays that night"
-- while the series has a tDJ -- the same shape as `duration_minutes`, where
-- leaving the field empty is itself the answer. If that case ever turns up it
-- needs a third state, and a third state needs a reason.
--
-- SHAPED LIKE `events.tdjs` and therefore like `teachers`: text[], not null,
-- default '{}', free text, no CHECK on the values and no length bound. Two
-- columns holding the same kind of thing under different rules would be the
-- smell. If a runaway array ever justifies a bound, all three get one in the
-- same migration.
--
-- THIS IS THE SECOND REQUEST FOR PER-OCCURRENCE DATA. The first was per-day
-- DURATION, in October, which designed `event_occurrences(event_id,
-- starts_at, duration_minutes)` and declined it on cost -- a sixth table plus
-- a fourth view inside content_checksum -- noting "revisit when a second real
-- case turns up". This is that case, and it is still NOT the table: the key
-- `(event_id, occurrence_date)` already exists here, with its RLS, its
-- grants, its moderation trigger and an editor section, and an exceptional
-- date already surfaces in the agenda's "À venir". A guest DJ on one Thursday
-- is exactly the kind of line that section exists to carry. `event_occurrences`
-- remains the right answer for the day a date needs its own LENGTH as well.
--
-- NO COLUMN-LEVEL GRANT IS NEEDED, unlike every content column on `events`.
-- 20260828190100 grants select/insert/update/delete on event_exceptions to
-- `authenticated` at TABLE level, so a new column is writable the moment it
-- exists. Worth stating because the opposite is true one table over, and the
-- failure there is a permission error naming the table rather than the column.
--
-- THE REVIEW TRIGGER NEEDS NOTHING EITHER. event_exceptions_flag_parent()
-- fires on any insert/update/delete and flags the parent without comparing
-- columns, so it cannot fall into the trap events_flag_review() fell into
-- with payment_methods. Checked, not assumed.
--
-- THE CHECKSUM WILL NOT MOVE on production, and this is a prediction made
-- before the push rather than an explanation after it. content_checksum
-- digests string_agg over each public view's row TEXT; production holds ZERO
-- exceptions, so that term is already the empty string and a new column
-- cannot change it. Dev, which has rows, is the project where it should move.
-- If prod's digest moves anyway, something other than this migration did it.
-- ============================================================================

alter table public.event_exceptions
  add column tdjs text[] not null default '{}';

comment on column public.event_exceptions.tdjs is
  'Who plays on this one date. Empty means inherit events.tdjs; a value '
  'REPLACES it rather than adding to it.';

-- A row that says nothing must not exist. `altered` is the kind for "this
-- date differs without moving or being cancelled", so a row carrying it with
-- neither a tDJ nor a note is a row with no content -- and every exception
-- row costs a pass through the moderation queue, because the trigger above
-- flags the parent on any write. The editor's rule, "clearing the last field
-- deletes the line", is the same rule; this is it in the one place that
-- cannot be bypassed.
--
-- A SEPARATE, NAMED CONSTRAINT, so reverting is one `drop constraint` -- the
-- shape 20261210120000 chose for events_cours_not_alone, and for the same
-- reason.
alter table public.event_exceptions
  add constraint event_exceptions_altered_says_something
  check (kind <> 'altered' or cardinality(tdjs) > 0 or note is not null);

-- The half that decides whether any of this reaches a reader. A column added
-- to the table and forgotten in the view builds a site with no error that
-- never shows the field -- the lesson 20261211120000 wrote down the hard way.
create or replace view public.event_exceptions_public as
  select x.event_id, x.occurrence_date, x.kind, x.note, x.moved_starts_at,
         x.tdjs
    from public.event_exceptions x
    join public.events e on e.id = x.event_id
   where e.status = 'approved';

notify pgrst, 'reload schema';
