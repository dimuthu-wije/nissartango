-- Spectacle and concert join the format list. Nothing leaves it.
--
-- WHY. Both were being described in a title because there was nowhere else to
-- put them, which is the same failure `formats` exists to end: a tango show at
-- a theatre and an orquesta típica playing live are things somebody buys a
-- ticket for, and the agenda could only call them `soiree` -- the value that
-- means "an evening of social dancing whose style is not tango".
--
-- THEY ARE NOT `demo` COMING BACK, and that is the line worth holding.
-- 20261012120000 removed `demo` because a demonstration is a thing that
-- happens INSIDE an event rather than a kind of event: three minutes of a
-- couple dancing in the middle of a milonga is still a milonga, and filing it
-- as a format meant the badge lied about what a reader would be attending.
-- A `spectacle` is the event -- a programme, a stage, a seat -- and a
-- `concert` likewise. So a milonga with a demo stays a milonga, and only an
-- evening somebody attends FOR the performance takes either value.
--
-- WHERE THEY SIT IN THE ORDER, which is a decision and not alphabetical.
-- format.js orders the badge list so the common pair reads chronologically
-- (`Cours · Soirée`, `Practica · Milonga`), and the common pair here is a show
-- or a concert followed by dancing -- a theatre at 20:00, a milonga after. So
-- both go BEFORE `milonga`: `Spectacle · Milonga` is the evening in the order
-- it happens, and `Milonga · Spectacle` would read as a demo, which is the
-- thing above says it is not.
--
-- Between the two it is arbitrary. `spectacle` first, because a concert with a
-- show in it and a show with a concert in it are the same evening and nobody
-- will tick both.
--
-- THERE IS A CLEAN DEPLOYMENT ORDER HERE, unlike 20261012120000 -- and the
-- difference is the whole reason that header said there was not. That
-- migration removed a value and added two in one statement, so the old editor
-- and the new CHECK wanted opposite orders. This one only ADDS, and an editor
-- that has not been redeployed simply does not offer the new boxes. So:
--
--     migration first, editor second
--
-- which is AGENTS.md's ordinary rule, applicable again because nothing is
-- being taken away.
--
-- `events_formats_sane_length` is untouched: still 1 to 3 formats per event.

alter table public.events
  drop constraint events_formats_known;

alter table public.events
  add constraint events_formats_known
  check (formats <@ array['cours', 'practica', 'spectacle', 'concert',
                          'milonga', 'stage', 'festival', 'marathon',
                          'encuentro', 'soiree']::text[]);
