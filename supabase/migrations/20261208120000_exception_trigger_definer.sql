-- ============================================================================
-- Cancelling ONE date has never worked for anybody. Reported 2026-12-08 by an
-- organizer, who saw:
--
--     Refusé : permission denied for table events
--
-- The symptom names `events` while the write was to `event_exceptions`, which
-- is the whole clue. `t30_event_exceptions_flag_parent` fires after every
-- insert, update and delete on event_exceptions and does a REAL statement
-- against another table:
--
--     update public.events set needs_review = true where ...
--
-- The function was created INVOKER -- no `security definer` -- so that UPDATE
-- is privilege-checked as the caller, i.e. as `authenticated`. And
-- `needs_review` is deliberately absent from the column-level UPDATE grant in
-- 20260828190100, whose own comment says why: "set by trigger, cleared by
-- mark_reviewed". So the trigger asks for exactly the one column the schema
-- spends a paragraph withholding, and PostgreSQL refuses the whole statement.
--
-- The refusal is a GRANT failure, not RLS. RLS returns no rows; a grant says
-- "permission denied for table". Reading the message as a row-security
-- problem is what makes this one hard to find from the outside.
--
-- NOT AN EXTERNAL-ORGANIZER BUG. `is_admin()` widens ROW reach; it is not a
-- different role and holds no extra column privileges. The admin is
-- `authenticated` too and is refused identically. Cancelling a whole event
-- does work, because `cancelled_at` IS a granted column -- which is why the
-- feature looked fine: the two cancellations are different code paths and only
-- the per-date one is broken.
--
-- WHY NOTHING CAUGHT IT. Every exception insert in supabase/tests/ runs as
-- postgres while seeding. Not one runs as `authenticated`, so 117 in-database
-- assertions and 42 HTTP proofs all stepped over it. rls_tests.sql gains that
-- case in this commit. Production holds zero exception rows, which is the
-- other half of the evidence: the path has never once completed.
--
-- WHY DEFINER AND NOT A GRANT. `grant update (needs_review)` would fix the
-- error and break the moderation queue -- an organizer could clear their own
-- review flag, and editing a live event would stop meaning anything. The
-- column stays withheld; the trigger stops asking as the caller. That is
-- already the established pattern here: mark_reviewed() is SECURITY DEFINER
-- for precisely this reason.
--
-- Note that events_flag_review(), the sibling trigger ON events, needed none
-- of this. It assigns to NEW in a BEFORE trigger, which is not a statement and
-- carries no privilege check. Only a trigger reaching across to ANOTHER table
-- does.
--
-- WHAT DEFINER BUYS THE CALLER: nothing. It sets needs_review = true on the
-- parent of the row being written, and RLS on event_exceptions already limits
-- that to events they are a member of (exceptions_member_all, via
-- is_event_member). The effect is adverse to them -- it sends their change to
-- the queue -- so there is no escalation to reason about. search_path is
-- pinned to '' already, as grants_check check 9 requires of every DEFINER.
--
-- No grant needs adding: 20260828190100 revoked EXECUTE on all functions in
-- public from anon/authenticated and set default privileges to keep revoking,
-- and `create or replace` preserves an existing ACL. grants_check check 3
-- asserts the callable list, and this function is not on it.
--
-- DEPLOYMENT ORDER: irrelevant. This replaces a function body and touches no
-- column, no view and no option the editor offers. Nothing to sequence.
-- ============================================================================

create or replace function public.event_exceptions_flag_parent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid := coalesce(new.event_id, old.event_id);
begin
  update public.events e
     set needs_review = true
   where e.id = target
     and e.status = 'approved'
     and e.needs_review = false;
  return coalesce(new, old);
end;
$$;
