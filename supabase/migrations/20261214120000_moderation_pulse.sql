-- ============================================================================
-- 20261214120000_moderation_pulse.sql
--
-- One number and one timestamp, so the poller can see the moderation queue.
--
-- WHY IT CANNOT ALREADY. workers/cron reads content_checksum every ten minutes
-- with the publishable key, and that view is computed over the three _public
-- views -- i.e. over APPROVED events only. A pending event changes nothing the
-- Worker can read: not the digest, not n_events, nothing. The queue could hold
-- a dozen submissions and every instrument this project owns would read
-- exactly as it does when the queue is empty.
--
-- WHAT THIS EXPOSES, and it is the whole of it:
--
--     n_pending           how many events are waiting
--     latest_pending_at   the newest of their created_at
--
-- No title, no organizer, no date, no slug, no body. Compare with
-- content_checksum, which already publishes three counts to anon. The decision
-- recorded here is that "how many events are waiting" is not a secret; if that
-- is ever judged wrong, the fix is to drop this view and give the Worker a
-- credential, not to half-hide the number.
--
-- WHY A TIMESTAMP AND NOT ONLY A COUNT. The count alone loses alerts. Approve
-- one while another arrives in the same ten-minute window and n_pending is
-- unchanged, so a poller watching the count says nothing about a submission
-- nobody has seen. max(created_at) over the pending rows only ever moves
-- forward as work arrives, so it is the honest watermark.
--
-- SECURITY_INVOKER IS OFF, deliberately and necessarily. anon holds no policy
-- on public.events and must not; the view bypasses RLS precisely so that the
-- one aggregate crosses the boundary and no row does. That is the same shape
-- as the _public views, and it is why the select list is aggregates over
-- subqueries rather than a projection of rows.
--
-- NOT AUTO-UPDATABLE, which matters here. 20261001140000 learned that a
-- recreated view in public can hand anon INSERT through a view that bypasses
-- RLS. A view whose select list is scalar aggregate subqueries, with no FROM,
-- is not auto-updatable at all -- but the revoke below is written anyway,
-- because "it cannot be written to" is a property of today's definition and
-- the revoke is a property of the grant.
--
-- grants_check.sql CHECK 1 ENUMERATES THE ENTIRE ANON SURFACE as an exact
-- string, so it is updated in the same change. That file has twice gone stale
-- on the day a migration was written; adding the name there is part of this
-- migration, not a follow-up.
--
-- THE CONTENT DIGEST DOES NOT MOVE, and that is correct. content_checksum
-- hashes the text of the three _public views; this view is not one of them and
-- recreates none of them. So the poller will not rebuild on this, and a
-- non-move here is the expected reading rather than a failed push -- the
-- counter-case pair described in AGENTS.md gotcha 9.
-- ============================================================================

create view public.moderation_pulse as
  select
    (select count(*)
       from public.events
      where status = 'pending')                      as n_pending,
    (select max(created_at)
       from public.events
      where status = 'pending')                      as latest_pending_at;

comment on view public.moderation_pulse is
  'How many events await moderation, and when the newest arrived. Two '
  'aggregates over public.events and nothing else -- no row crosses. Read by '
  'workers/cron with the publishable key, because content_checksum is '
  'computed over the approved-only _public views and is blind to the queue.';

revoke all on public.moderation_pulse from anon, authenticated;
grant select on public.moderation_pulse to anon, authenticated;

notify pgrst, 'reload schema';
