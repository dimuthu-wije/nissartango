-- `cours` may no longer be an event's only format.
--
-- THE DECISION, 2026-12-10: a class is part of an event, never the event
-- itself. An organizer ticking Cours must also say what it is a class WITHIN
-- -- the practica that follows it, the soirée it opens, the stage it belongs
-- to.
--
-- WHAT THIS COSTS, named here rather than discovered later. A weekly class
-- with nothing after it is a real and common thing on this coast, and this
-- constraint does not make it stop existing -- it makes it unsayable. The
-- predictable response from somebody who wants their Tuesday beginners' class
-- listed is to tick a SECOND box that is not true, and the agenda then
-- advertises a practica nobody will run.
--
-- That is the same failure the old `type` enum had: a Corsican dance evening
-- was stored as a `milonga` because no other value fit, "and its page said so
-- to a reader" (AGENTS.md). A constraint narrower than reality is not obeyed;
-- it is satisfied with a false value. The objection was put to the maintainer
-- on 2026-12-10 and the rule was chosen anyway, which is his call to make. It
-- is written down so the first mis-tagged class is recognised as this
-- decision's bill rather than as an organizer's mistake.
--
-- WHY `array_remove` AND NOT `formats <> array['cours']`. `{cours,cours}` is
-- legal today: distinctness needs a subquery a CHECK may not contain (0A000),
-- so only a length bound exists and duplicates die in format.js instead --
-- tests/format.test.js:35 says exactly that, in as many words. The simpler
-- formulation would let `{cours,cours}` through, and it renders as "Cours":
-- this rule's own case wearing a hat.
--
-- EDITOR FIRST, MIGRATION SECOND -- the opposite of 20261203120000, and the
-- direction is the reason. Adding a value breaks nothing in an editor that
-- does not offer it yet, so an addition deploys migration-first. This takes a
-- possibility AWAY, so between the two deployments one order has the database
-- refusing what the form still offers, as a 23514 whose message nothing on
-- screen explains, and the other has the form refusing what the database
-- would still have accepted. Only the second is harmless.
--
-- `add constraint` VALIDATES EXISTING ROWS, so this fails loudly if any row
-- carries cours alone. That is the good direction, and the reason
-- 20261012120000 counted its `demo` rows before pushing. Measured 2026-12-10
-- before writing this: production's only event is `{milonga}`. But that
-- reading came from the local snapshot, which is built from `events_public`
-- and therefore shows APPROVED rows only -- a pending or rejected class would
-- not appear in it and would still fail the push. The reading that settles it
-- is
--
--     select count(*) from public.events where 'cours' = any(formats);
--
-- and it must be 0 on each project before the push.
--
-- NEITHER `events_formats_known` NOR `events_formats_sane_length` IS TOUCHED:
-- still ten legal values, still 1 to 3 per event. This is a third, separate
-- constraint, so reverting it is a one-line drop rather than a redefinition.
-- And it is deliberately NOT named `events_formats_something`, because
-- tests/format.test.js finds the value list by matching
-- `events_formats_known[\s\S]*?array[...]` over the concatenated migrations --
-- a sibling whose name starts the same way would be a trap for that regex.

alter table public.events
  add constraint events_cours_not_alone
  check (not ('cours' = any(formats))
         or cardinality(array_remove(formats, 'cours')) > 0);

comment on constraint events_cours_not_alone on public.events is
  'Un cours accompagne un événement, il ne peut pas en être le seul type. Décidé 2026-12-10 ; voir 20261210120000 pour ce que la règle coûte.';
