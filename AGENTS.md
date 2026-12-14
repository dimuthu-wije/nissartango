## Development

When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)



## What this is

A French-language agenda for Argentine tango across Nice and the Côte d'Azur —
classes, practicas, spectacles, concerts, milongas, stages, festivals,
marathons, encuentros, soirées — the ten `formats` of the schema below, in
the same order, because a list of what this covers that is missing one is a
list that has started rotting. Covers my own
events and other organizers'. Roughly 200 events a year expected. I'm the sole
maintainer.

**TANGO ONLY**, decided 2026-12-08, reversing "tango-first but not tango-only"
which this file had asserted since 2026-10-01. Bachata, kizomba and danse corse
were on the agenda on purpose; they are not any more.

**The public text moved first and the decision was written here last**, which
is the wrong order and is why this paragraph says so. The lede became "de tango
argentin" on 2026-12-02; the footer dropped "et des danses sociales" and the
meta description followed on 2026-12-08. For six days the site said one thing
and this file said the opposite, and nothing in either would have told you.

**What the reversal costs, named rather than left to be discovered.** `soiree`
was added to `formats` on 2026-10-01 FOR the non-tango evening — see the
Content model below, and `20261001130000`, whose whole subject is "Ticking
Soirée on Danse corse returned ...". That justification has now lapsed. The
value is NOT being removed today, deliberately: a legal value no row uses costs
nothing, while dropping one is the migration shape `20261012120000` proved has
no clean deployment order. Decide it when something actually wants the slot,
and decide it on its merits — a tango evening that is not a milonga is a thin
case, but it is not an empty one.

**Three places still carry the old scope and are NOT updated by this edit**, so
that they are findable rather than surprising:

    src/lib/format.js          its header explains `soiree` by "this agenda is
    editor/public/format.js    tango-FIRST, not tango-only" — a verbatim copy,
                               so both move together or neither does
    tests/format.test.js:73    the same sentence, in a test comment
    scripts/preview-events.mjs a "Bal bachata & kizomba" and a "Stage de danse
                               corse", now off-scope fixture rows

The two migrations that say it (`20261001120000`, `20261001130000`) stay
untouched and always will: they are applied history explaining a decision that
was real on the day it was made.

Live at **https://nissartango.fr**

## Stack

| Layer | Choice |
|---|---|
| Framework | Astro 7.2.4, static output. `@astrojs/cloudflare` is a dependency but is **not** configured in `astro.config.mjs` — checked 2026-09-19. The build is plain static and the adapter is unused; it is presumably being kept for the editor deployment. |
| Host | Cloudflare Workers with static assets |
| Repo | GitHub `dimuthu-wije/nissartango`, auto-deploys on push to `main` |
| CMS | None. Content lives in Supabase; the site builds from `data/snapshot.<ref>.json`. Sveltia was removed and `/admin/` 404s. |
| Domain | OVH registrar, Cloudflare DNS |
| Local | macOS, Node 22 via nvm, project at `~/dev/nissartango` |

## Content model

Three collections, defined in `src/content.config.ts`, all built from the
snapshot. The field names are the database's, in snake_case. Checked against the
schema 2026-09-19; the camelCase list that used to be here was the markdown era
and matched nothing in the code.

**`events`** — `db_id`, `slug`, `legacy_slugs` (array), `title`, `formats`
(array), `starts_at`, `duration_minutes`, `timezone`, `recurrence`
(none/weekly/biweekly/monthly), `recurrence_end`, `location_name`,
`location_address`, `location_postal_code`, `city`, `organizer_id`, `teachers`
(array), `tdjs` (array), `price_full`, `price_member`, `price_note`, `payment_methods` (array),
`signup_url`, `image_path`, `image_file`, `body`, `cancelled_at`,
`cancellation_note`, `created_at`, `updated_at`

**`formats`, not `type`.** There was a single `type` enum column
(cours/practica/milonga/stage/demo/festival) until 2026-10-01, when it was
replaced by a text[] of the same slugs plus `soiree`, and then dropped
(`20261001120000`, `20261001140000`). Two reasons, and the first is the one
that forced it: an evening is often a class AND then dancing, and one value
cannot say both — production encodes it in a title, "Milonga précédée d'une
practica", which nothing can filter on. The second is that every enum label was
tango vocabulary while the agenda WAS THEN tango-first and not tango-only, so
a Corsican dance evening was stored as a `milonga` and its page said so. That
premise expired on 2026-12-08 — see "What this is" — but the reasoning is
kept in the past tense rather than deleted, because it is why the column has
the shape it has.

The dance STYLE is deliberately not a column: it is in the title of every such
event, and a `dance` field earns its keep only once something filters on it.

**The list changed again on 2026-10-13**, applied to production as
`20261012120000`: `demo` left it, `marathon` and `encuentro` joined. A
demonstration is a thing that happens INSIDE an event rather than a kind of
event somebody travels to; a marathon and an encuentro are the opposite, and on
this coast people come from Italy for exactly those. Zero rows carried `demo`,
measured before the push rather than assumed — and `add constraint` validates,
so a row that did would have failed loudly instead of leaving a table its own
CHECK forbids. That migration left eight values.

That migration also proved there is **no clean deployment order** when one
statement both removes and adds a value — see its header, which said there was
until it was corrected. Editor first was chosen arbitrarily; the two were run
back to back and the window was seconds.

**`spectacle` and `concert` joined on 2026-12-03** (`20261203120000`), making
the ten legal values:

    cours  practica  spectacle  concert  milonga
    stage  festival  marathon   encuentro  soiree

Both were being written into a title because the only field that could hold
them said `soiree` — which then meant an evening of social dancing whose
style is not tango, a definition the 2026-12-08 reversal to TANGO ONLY left
without a subject — so a concert's badge read "Soirée". **They are not `demo`
returning**, and that is the line to hold when one is used: a demonstration is
three minutes inside a milonga and the evening is still a milonga, whereas a
spectacle or a concert is the event somebody bought a seat for. A milonga with
a demo keeps one format.

They sit BEFORE `milonga` in the order, which is the badge reading order and
therefore a decision: `Spectacle · Milonga` is a theatre at 20:00 and dancing
after, in the order it happens, while `Milonga · Spectacle` would read as a
demo during a milonga. `tests/format.test.js` asserts both orderings collapse
to the first.

**This one HAS a clean deployment order**, unlike the migration above, and the
difference is exactly why that header had to be corrected: adding a value
breaks nothing in a deployed editor that does not offer it yet, so it is
AGENTS.md's ordinary **migration first, editor second**. Only a statement that
also removes a value has no safe order.

**`cours` MAY NOT BE AN EVENT'S ONLY FORMAT since 2026-12-10**
(`20261210120000`, `events_cours_not_alone`). A class is part of an event and
never the event itself, so ticking Cours requires saying what it is a class
within — the practica after it, the soirée it opens, the stage it belongs to.
Decided by the maintainer on 2026-12-10, replacing a monthly grid of
classes-only that had been designed the same morning and that this rule makes
permanently empty.

**The objection is recorded because it has a predictable bill.** A weekly class
with nothing after it is a common thing on this coast, and the constraint does
not remove the case — it makes it unsayable. Somebody who wants their Tuesday
beginners' class listed will tick a SECOND box that is not true, and the agenda
will advertise a practica nobody runs. That is the old `type` enum's failure
exactly: a Corsican dance evening stored as a `milonga` because no other value
fit, and its page saying so to a reader. **So the first mis-tagged class is this
decision's bill, not an organizer's mistake** — which is the whole reason this
paragraph exists rather than a note saying the rule was added.

**It deploys EDITOR FIRST, migration second** — the mirror image of the
paragraph above, and the reason the distinction is worth having at all. An
addition breaks nothing in an editor that does not offer the value yet. A
RESTRICTION has two orders and only one is harmless: migration first leaves the
database refusing what the form still offers, as a 23514 whose message nothing
on screen explains, while editor first leaves the form refusing what the
database would still have taken. So: **adding a value is migration-first,
removing a possibility is editor-first.**

Three things it is NOT: it does not touch `events_formats_known` or the length
bound; it is a separate constraint so reverting is a one-line drop; and it is
deliberately not named `events_formats_*`, because `tests/format.test.js` finds
the value list by matching `events_formats_known[\s\S]*?array[...]` over the
concatenated migrations and a sibling with that prefix would be a trap for the
regex.

It also made one existing comment false, which is the dependency worth knowing:
`tests/format.test.js` said the CHECK "cannot refuse `['cours','cours']`". It
can now — `cardinality(array_remove(formats,'cours')) > 0` fails on it, which is
why the constraint is written that way and not as `formats <> array['cours']`.
Distinctness in general is still unenforceable (0A000), so `{milonga,milonga}`
remains legal and `formatsOf()` is still what collapses it.

**APPLIED TO BOTH PROJECTS ON 2026-12-10**, editor first, then dev, then prod.
`supabase migration list` reads `{"local":"20261210120000","remote":
"20261210120000"}` on each. Verified three ways per project rather than on the
push's own word, and the third is the only one that proves the constraint
BITES:

    migration list            it is in the history, read from the table
    pg_get_constraintdef      CHECK ((NOT ('cours' = ANY (formats)))
                                     OR (cardinality(array_remove(formats,
                                                     'cours')) > 0))
    a rolled-back insert      cours alone -> refused, naming the constraint
                              cours+practica -> accepted

**The count that gated it settles the snapshot question too.** Production, read
from `public.events` and NOT from `events_public`, so `pending` and `rejected`
are included: **1 event, 0 carrying `cours` at all.** The migration's own header
had to caveat its figure because it came from the local snapshot, which is built
from the approved-only view; this is the reading that does not need the caveat,
and it agrees. Dev was not empty either — 1 organizer, 3 events from
`seed-dev-editor.sh` — so `add constraint` validated against real rows on both.

**THE CHECKSUM DID NOT MOVE, and that is correct here.** `content_checksum`
reads `3852215eb0e9a755045f145c6eadffd1` in the database and in the deployed
`build-info.json`, so the poller did not fire and nothing was rebuilt. Gotcha 9
ends by saying a schema change reaching a public view moves the digest although
no content changed; **this is the counter-case, and the pair is the rule**: the
digest is over each row's TEXT, so recreating a view or appending a column moves
it and a constraint does not. A non-move after a migration like this one is the
expected reading, not a failed deploy.

**The monthly grid of classes-only, designed the same morning, is dead by
construction** and is NOT a to-do. Reviving it means dropping this constraint
FIRST — one line, which is why it is a third constraint rather than a
redefinition of `events_formats_known`. Decide it on the argument above, not on
the grid: the objection that a standalone weekly class is a real and common
thing did not stop being true when the rule was chosen.

`formats` is `not null`, constrained by `events_formats_known` (containment, not
an enum — see the comment in `20260930120000`) and bounded at three. The labels
live in `src/lib/format.js`, copied verbatim to `editor/public/format.js`, with
`tests/format.test.js` reading the migrations to keep the list and the CHECK in
step. That test exists because they diverged: `soiree` was legal in the CHECK
and not in the enum, and since the editor wrote `formats[0]` into `type`, the
first use of the feature failed.

**`tdjs` is who plays, added 2026-12-11** (`20261211120000`), shaped exactly
like `teachers`: `text[] not null default '{}'`, free text, no CHECK and no
length bound. It is read in three places — under the title in an agenda row,
under the title on a card, and as `tDJ(s) : …` under the date on the event
page — which is what earns it a column where the dance STYLE and the LEVEL
still do not have one. Empty is the common case, since only a milonga or a
soirée has a tDJ, and every template renders nothing at all rather than a
label with a dash after it.

It also moved the organizer's name: it had the slot under the row title and is
now beside the venue in `--muted`. On the event page nothing moved, because the
organizer was never under the title there — it is in the details list under
"Organisé par", and that `<dt>`, like every other on that page, is clipped and
exists for a screen reader only.

`payment_methods` HAS a length bound and these two do not, which is a
deliberate difference rather than drift: that column is written from
checkboxes over a closed list of four, while teachers and tDJs are human names
typed by hand. If a runaway array ever justifies a bound, both should get one
in the same migration.

**APPLIED TO BOTH PROJECTS ON 2026-12-11**, migration first and editor second
— the opposite of `20261210120000` the day before, because this one ADDS and
that one removed a possibility. Verified per project rather than on the push's
own word, and the four readings are not interchangeable:

    migration list        it is in the history, read from the table
    the TABLE has tdjs    information_schema
    the VIEW has tdjs     the half that matters -- fetch-content reads
                          events_public with `select=*`, so a column added to
                          the table and forgotten in the view builds a site
                          with no error that never shows the field
    has_column_privilege  insert and update, for `authenticated`
    a rolled-back edit    needs_review goes true, which is the only one that
                          proves the column reached the trigger's comparison

**The site deployed BEFORE the column existed, deliberately and safely.** The
real snapshot had no `tdjs` key and `content.config.ts` defaults it to `[]`, so
the templates rendered nothing for it — proven by building both ways before the
push rather than assumed. That is why the order of the site deploy and the
migration did not matter here, while the order of the EDITOR and the migration
did.

**`organizers`** — `db_id`, `name`, `slug`, `website`, `instagram`, `facebook`,
`tiktok`, `created_at`, `updated_at`, `contact_email`, `contact_phone`.

**There is still no `email` and no `phone` here, and `contact_*` is not them.**
The private pair is absent from the public view as well as from this schema, and
that absence is the boundary keeping organizer contact details out of a public
build and a public repo. They exist in production and in the private
`nissartango-backups` repo, nowhere else. This file previously listed both as
organizer fields, which described the boundary backwards.

`contact_email` and `contact_phone` are a different fact, added 2026-09-22
(`20260922120000_organizer_public_contact.sql`): what an organizer **chose to
publish**, rather than how I reach them. They are public on purpose, rendered on
the event page, and the database refuses to hold either without a consent
timestamp beside it — `contact_email_consent_at` / `contact_phone_consent_at`,
which are themselves private and are NOT in the view. A form that forgets the
"published publicly, permanently" checkbox cannot write the column.

They exist because their absence was causing the leak the build warns about:
with nowhere sanctioned to put a phone number, it goes in an event's `body`.
`verify-build.mjs` still notices a contact detail in free text, but the warning
now means "check they meant to, and tell them about the field" rather than
"this is about to enter git forever", which stopped being true when
`data/snapshot.json` left the index on 2026-09-17.

**`exceptions`** — `event_id`, `occurrence_date`, `kind`
(cancelled/moved/**altered**), `note`, `moved_starts_at`, **`tdjs`** (array)

**`altered` and `tdjs` joined on 2026-12-14** (`20261214130000` and
`20261214140000`, two files because PostgreSQL refuses to USE an enum value in
the transaction that added it and each migration runs in one). They answer the
most common variation a milonga has: a guest DJ on one date of a series. Until
then `events.tdjs` was one value for the whole series and the only place for
that was the description, where nothing can read it.

**EMPTY MEANS INHERIT; a value REPLACES.** Decided by the maintainer. There is
deliberately no way to say "nobody plays tonight" while the series has a tDJ —
the same shape as `duration_minutes`, where leaving the field empty is itself
the answer. `occurrence()` in `src/lib/occurrences.js` resolves it ONCE, so
every template reads `o.tdjs` and none of them carries the fallback.

**`altered` exists so a tDJ change is not filed as `moved`.** The constraint is
`(kind = 'moved') = (moved_starts_at is not null)`, so without a third value a
date whose only change is its DJ would be recorded as moved to the time it was
always at — and the page would say **déplacée** and emit `previousStartDate`,
publishing a reschedule that never happened. That is exactly why per-day
DURATION was refused this table in October; the same trap, avoided this time by
paying for one enum value.

**An enum, where `formats` abandoned its own.** Not an inconsistency: `formats`
is an open vocabulary that grows whenever the agenda meets a new kind of
evening, while `kind` enumerates the three things that can happen to a date.
Each is read by name in `occurrences.js` and renders differently, so a fourth
would be a code change however the column is typed.

`event_exceptions_altered_says_something` refuses an `altered` row carrying
neither a tDJ nor a note — a row with nothing to say, which would still cost a
pass through the moderation queue, since the trigger flags the parent on any
write. A separate named constraint, so reverting is one `drop constraint`.

**No column-level grant was needed**, unlike every content column on `events`:
`20260828190100` grants `authenticated` select/insert/update/delete on
`event_exceptions` at TABLE level. And `event_exceptions_flag_parent()` needed
nothing either — it fires on any row change without comparing columns, so it
cannot fall into the trap `payment_methods` fell into. Both checked, not
assumed.

**WHERE A READER ACTUALLY SEES IT, measured rather than hoped:**

    agenda row        a date inside the seven-day window shows ITS tDJ
    card              the date the card advertises, so a guest on the next
                      occurrence is named rather than hidden behind the usual
    event page        « — tDJ : Marco Lenzi » on that date's line only, and
                      nothing on the dates that inherit
    schema.org        each occurrence node carries its own `performer`
    beyond 7 days     THE EVENT PAGE AND NOWHERE ELSE — see the note under
                      `sections()` below

**The editor's Exceptions section became `datesSection()`**, a grid of every
date of the series over six months: one row per date, with état, heure, tDJ and
note. It REPLACES the old list rather than sitting beside it, because the key
is `(event_id, occurrence_date)` — one row per date — and two interfaces
writing that row would let an organizer cancel a date in one and give it a DJ
in the other. Each row saves itself on change, and clearing a row deletes it.

## Key files

```
astro.config.mjs              site URL + i18n (fr default, en prefixed)
wrangler.jsonc                workers_dev false, preview_urls true, custom domains
src/content.config.ts         all three collection schemas, built from the snapshot
src/lib/occurrences.js        expand() / upcoming() / nextDate() / RECURRENCE_LABELS
src/lib/content.ts            loadAgenda() / socialLinks() / priceSummary() / formatters
src/lib/snapshot-path.mjs     which snapshot file a build reads, keyed by project ref
src/lib/redirects.mjs         public/_redirects, generated from events.legacy_slugs
scripts/db-push.sh            migrations to a HOSTED project, naming the ref first
src/data/nav.ts               the navigation, in one array
src/styles/fonts.css          @font-face, GENERATED by scripts/make-fonts.mjs
src/styles/tokens.css         THE design values, light + dark. The only place
                              a colour or a size may be written down; copied
                              verbatim to editor/public/tokens.css
src/styles/base.css           element defaults and the page shell
src/layouts/Layout.astro      shell markup and OG tags; imports the two above
src/pages/index.astro         agenda listing
src/pages/archives/index.astro  past events, grouped by year
src/pages/evenements/[slug].astro      event detail
src/pages/build-info.json.ts  the deploy's own receipt: ref, commit, counts
scripts/fetch-content.mjs     fetches Supabase -> snapshot
scripts/preview-events.mjs    a fake agenda to design against; local only
scripts/check-editor-deploy.mjs  npm run check:editor -- is the editor
                              serving what editor/public/ holds?
```

Every path above was confirmed to exist on 2026-09-19. The list previously named
`src/lib/events.ts` and `src/pages/evenements/[...slug].astro`; neither has ever
existed under those names in this layout, and `src/content.config.ts` was listed
twice.

### Handovers and briefings — `docs/`

**Read the highest-numbered one before starting.** It records what a stage of
work established and the corrections it owed: which instruments lied, which
confident claim turned out not to describe this project, and why something is
the way it is when the code alone does not say.

    docs/DESIGN.md            the design system: the palette with every
                              contrast ratio MEASURED, the type scale, the
                              spacing and shape language, and an explicit
                              list of what was NOT taken from the reference.
                              In English, like the rest of docs/ and unlike
                              the two guides -- it is a build document, not
                              an operating one.
    docs/GUIDE-admin.md       what only the admin can do, and where each thing
                              lives: the queue's three buttons and which one
                              removes a live event, inviting somebody, creating
                              an organizer (SQL only, by design), the deploy
                              order when a migration and the editor change
                              together, and how to confirm any of it worked.
                              Companion to editor/public/aide/, which is the
                              same thing for an organizer. BOTH ARE IN FRENCH,
                              unlike the rest of docs/: a handover is for
                              whoever takes the code over, an operating guide is
                              for the person who runs this, and he reads French.
    docs/HANDOVER-stage6.md   the editor arc, e22ca1d..3522615
    docs/HANDOVER-stage5.md   auth blocking facts, production as of 2026-09-19
    docs/BRIEFING-stage5.md   WHY the schema is shaped this way -- the views as
                              the column whitelist, user_roles vs a JWT claim,
                              and why the editor is a separate deployment
    docs/DRAFT-free-text-section.md
                              SUPERSEDED. The authority is
                              supabase/PROJECT_SETUP.md:989. Kept for one
                              measurement recorded nowhere else: build 9597906f,
                              which proved verify:build had never run on a deploy

The briefing is the one to read before designing anything that touches
`events_public`, `user_roles`, or the editor's deployment shape; its §1-§3 have
not aged.

All three carry a preface listing what has been superseded. **Read that box
before the body** — and read what it says is still current, which is the half a
reader is likeliest to discount once part of a document is marked stale.

All three were written into `Claude outputs/` first, which is **gitignored**
(`.gitignore:79`), and all three were moved here on 2026-09-22. A stage 5.1
handover was pasted into a session and never written down anywhere, so nothing
records what it said.

`Claude outputs/` remains ignored and is the right place for working output —
it is empty as of 2026-09-22. A handover is not working output, and neither is
the evidence behind a decision.

Two sessions in a row searched for these, read an empty result as "none exist",
and were wrong in both directions — first that there were none, then that the
ignored ones were tracked. Hence the explicit path above.

**Write the next one into `docs/` and commit it in the same breath.** The repo
is PUBLIC, which is a constraint on what a handover may contain, not a reason to
leave it out of git: nothing in one should need a secret to be useful.

## Decisions made, and why

- **Astro over Next.js/plain HTML** — zero JS by default, good SEO, shared
  layouts without a React runtime.
- **French-first, English deferred.** English will cover UI chrome and a few
  practical pages only. Per-event translation was deliberately dropped: 200
  events a year of translation maintenance for near-zero value, since dates,
  venues and prices are already comprehensible and tango titles are proper nouns.
- **Date-prefixed slugs** (`2026-09-01-practica-mardi`). Locked in — links are
  shared publicly, so changing this breaks them.
- **Recurrence expands at build time.** One file generates many agenda rows but
  a single detail page describing the series. Per-occurrence pages were rejected
  as thin duplicate content.
- **Social handles, not URLs.** Store `nissartango`, build the link in template.
- **Contact info on the organizer, not the event** — avoids the same handle
  being typed (and mistyped) across dozens of events.
- **Email and phone never reach the build.** Not "deliberately not rendered",
  which is what this line used to say: they are excluded from the public view,
  so the build never receives them and no template mistake can leak them.
- **The agenda is two sections: news and furniture.** Decided 2026-10-03.
  `sections()` in `src/lib/occurrences.js` splits the upcoming occurrences into
  `stream` -- one-off events, plus the dates a regular does NOT behave normally
  -- and `regulars`, one entry per series.

  Measured before: a single weekly milonga occupied EIGHT consecutive rows,
  identical but for the date, with two events in the database. At ~200 events a
  year and half a dozen weekly regulars that is several hundred near-identical
  rows between a reader and the thing that is actually unusual. A weekly
  practica is furniture; a festival on 14 November is news; one chronological
  list buries the news under the furniture.

  THE CANCELLATION LANDING IN THE STREAM IS THE POINT, not a side effect.
  "Pas de milonga à la Casita ce jeudi" is the most useful line the agenda can
  carry about a regular, and it used to sit among seven identical rows saying
  the opposite. Collapsing the series makes an exception the ONLY time that
  event appears chronologically, so it cannot be missed.

  `sections()` takes the occurrences `partition()` already produced rather than
  expanding again: two expansions of the same events could disagree about which
  dates exist, and not disagreeing is why `partition()` exists at all.

  Honest limitation, visible today: with two events in the database, "À venir"
  contains ONLY a cancellation, so the first thing a visitor reads is something
  that is not happening. That inverts as soon as there are real one-off events.
  Judge the balance again at twenty, not at two.

  **`sections()` NO LONGER FEEDS THE SITE, and the promise above went with
  it.** `horizon()` replaced it — its own comment says so — and `loadAgenda()`
  calls `horizon()`. The two do not behave the same: horizon's rule is that an
  event with ANY date inside the seven-day window is already shown there, and
  a weekly milonga always has one, so it never earns a card and **its
  exceptional dates beyond the window appear nowhere at all**.

  Measured 2026-12-14 on the fixture, which has carried a cancelled date and a
  moved one the whole time: **zero stamps on the home page**. So the sentence
  in capitals above has been false of the shipped site since horizon() landed,
  and nothing said so.

  A fourth list was written that restored it — a « Changements » section
  carrying every exceptional date past the window — and **the maintainer
  declined it on sight**, 2026-12-14. It was removed whole, plumbing included,
  rather than left as an output nobody consumes. The consequence is therefore
  chosen rather than inherited: **an exceptional date more than seven days out
  — a cancellation, a move, or a guest tDJ — is visible on the event page and
  nowhere else.** `editor/public/aide/` says so to organizers in those words.

  The paragraphs above are kept because they are still the right argument for
  collapsing a series into one row. Only the claim about where a cancellation
  lands has expired.

- **One duration per event, and leaving it empty is an answer.** Decided
  2026-10-02. `duration_minutes` is a single column, so a multi-day workshop
  whose Saturday runs three hours and whose Sunday runs two cannot be described
  by it — and an exception's `moved_starts_at` moves a *start*, not a length.
  The sanctioned shape for that case is to leave the field empty and put the
  schedule in the description: the page then says only when it starts, and no
  `endDate` is published at all, which beats publishing an end nobody chose.

  Per-occurrence durations were designed and NOT built. The honest version is
  `event_occurrences(event_id, starts_at, duration_minutes)` replacing
  `extra_dates` — each date with its own start and length. It was declined for
  now on cost, which is the sixth-table cost `20260930120000` sets out plus a
  FOURTH view inside `content_checksum`, which the poller and `build-info.json`
  both read. Revisit when a second real multi-day event has genuinely differing
  days; one case is not enough to know whether per-day *starts*, breaks or two
  sessions a day are wanted too.

  Rejected on the way: putting the duration on `event_exceptions`. Its
  constraint is `(kind = 'moved') = (moved_starts_at is not null)`, so a day
  changing only in length would have to be filed as "moved" to the time it was
  always at — and the page then labels it **déplacée** and emits
  `previousStartDate`, publishing a claim that something was rescheduled when
  it wasn't. A different Sunday schedule is also not an *exception*; it is the
  schedule, and it does not belong in a section called Exceptions.

- **The page shows a time SPAN, not just a start.** `duration_minutes` had
  exactly one use in the whole site until 2026-10-02 — schema.org's `endDate` —
  so it was public to machines and invisible to readers. The Mauro et Sol
  workshop's markup said three one-hour sessions for 120 € while the page said
  only "à 18:00": wrong only where nobody looks. `src/lib/span.js` renders
  "de 18:00 à 21:00", or "de 21:00 à 01:00 (le lendemain)" when it crosses local
  midnight — decided by comparing local date keys, not clock faces, so 23:30 +
  20 min and 23:50 + 20 min are told apart. The agenda listing deliberately
  still shows a start time only; 44 rows each carrying a span is density nobody
  asked for.

- **Media lives in Supabase Storage and is pulled into `src/assets/events` at
  build time.** Proven end to end on 2026-09-26; before that these lines said
  media "would go in `public/uploads/events`, not `src/assets`", which was the
  markdown-era plan and had been superseded without the note being updated. It
  is what made `image_path` look unbuilt when it was finished.

  The actual pipeline:

      events.image_path  <organizer_id>/<event_id>/<filename> in the PRIVATE
                         event-images bucket (20260828190200_storage.sql)
      fetch-content.mjs  downloads each referenced object with the ANON key,
                         via the bucket's read policy, into src/assets/events/
                         named flatten(image_path)
      events.image_file  that flattened filename, set by fetch-content
      [slug].astro       import.meta.glob over src/assets/events, rendered
                         through Astro's <Image>

  `src/assets` and not `public/uploads` precisely BECAUSE Astro processes and
  hashes it: the flyer comes out as a hashed WebP with a srcset. Measured with
  a real 600x400 PNG — one upload, one download, `<img srcset>` with 400w and
  600w WebP, and **no `supabase.co` anywhere in the built HTML**.

## Gotchas learned the hard way

1. **Blank optional fields arrive as `""`, not as absent.** Zod's `.optional()`
   rejects empty strings, which fails the build. All optional fields use
   `z.preprocess` helpers (`optionalString`, `optionalUrl`, `optionalDate`)
   that convert `""` to `undefined`. Written for Sveltia; still true of anything
   that submits an empty form field, so it stays.
2. **THE SVELTIA SECTIONS OF THIS FILE WERE STALE AND ARE STRUCK.**
   `public/admin/config.yml` does not exist and `https://nissartango.fr/admin/`
   404s. Every collection is built from the snapshot via `snapshotLoader` in
   `src/content.config.ts`, and `fetch-content.mjs` never writes to
   `src/content/`. Six tracked files under `src/content/events/` and
   `src/content/organizers/` were dead Sveltia-era content that nothing loaded
   and that had drifted from the database — the tracked
   `2026-09-01-practica-mardi.md` said `location: "Salle à confirmer"` and
   `price: "10€"` where the snapshot's row said neither. The drift was measured
   2026-09-17; the files were deleted in `b8abc2b`, committed 2026-09-19.

   That strike was incomplete when it was written. Five further CMS references
   survived elsewhere in this file — the media decision above, gotchas 3 and 4,
   and two Outstanding items — and were corrected on 2026-09-19. A fix that
   lands in one place and declares the file done is the recurring failure in
   this project; grep the whole file before claiming a section is struck.
3. **A failed build doesn't take the site down.** Cloudflare keeps the last good
   deployment, so a broken build leaves the site looking perfectly correct while
   content changes stop reaching it.

   **Broken deploys are no longer silent.** `workers/build-notifier/` emails on
   build failure, and only on failure. It has actually delivered: two emails for
   builds `f5116ffa` and `8c421f1c` on 2026-09-14, and no email for the success
   that followed — recorded in `workers/cron/OPERATIONS.md`.

   But an absence of mail is not proof of health: a Worker that stops running
   triggers no builds and so emits no events, which looks identical. To confirm
   a deploy positively, require that `built_at` has MOVED:

       curl -s "https://nissartango.fr/build-info.json?t=$(date +%s)"

   A stale cache can only return an older `built_at`, never a newer one, so a
   move is conclusive while a non-move is ambiguous. See
   `workers/build-notifier/README.md` for why that asymmetry is the whole test.
   Gotcha 11 adds one more innocent reason a non-move can happen.

   **That file is PRETTY-PRINTED** — `JSON.stringify(body, null, 2)` — so every
   field reads `"commit": "..."` with a space after the colon. A grep for
   `'"commit":"'` matches nothing and yields an empty string, which in a polling
   loop is indistinguishable from "the site returned nothing" and from "not
   deployed yet". That cost three false alarms on 2026-09-26. Parse it (`jq`,
   `python3 -m json.tool`) or strip whitespace first; do not pattern-match
   compact JSON against it.
4. **Always `git pull` before working.** The reason is no longer the CMS —
   nothing commits to GitHub on its own now. Content lives in Supabase and
   reaches the site through the poller's deploy hook, which produces a
   deployment and no commit. The reason now is that this project is worked from
   more than one session: on 2026-09-19 a session was briefed that HEAD was
   `aa57a14` and found `main` already one commit past it, pushed and deployed.
5. **`workers_dev` is false.** `nissartango.fr` is the only production URL. The
   `*.workers.dev` address no longer resolves.
6. **Astro 7 is past Claude's training cutoff.** Verify Astro API details against
   current docs rather than assuming; the running dev server is more
   authoritative than recalled syntax. The `loader:` property on collections and
   the `@astrojs/cloudflare/entrypoints/server` main path are both current-form.
7. **Run `npm run build` locally before every push.** Faster than reading
   Cloudflare build logs.
8. **`supabase db push` targets whatever is LINKED, and that is production.**
   `supabase/.temp/project-ref` read `eqcgeqzzuzcwrflwasjo` on 2026-09-19, so
   intending "try it on dev first" and typing the obvious command would have
   migrated production and reported success. The project names are backwards
   too, so nothing on screen would have contradicted you. Use
   `./scripts/db-push.sh dev|prod`, which pushes by `--db-url` and prints the
   ref — read out of the connection string, not out of the argument — before it
   touches anything.
9. **A dry run and a real push look almost the same on screen.** Both name the
   same migration and both end `Finished supabase db push.` Measured
   2026-10-01, pushing `20260930120000_payment_methods.sql` to production:

       dry run  {"upToDate":false,"dryRun":true, "migrations":[...],"message":"Finished supabase db push."}
       real     {"upToDate":false,"dryRun":false,"migrations":[...],"message":"Finished supabase db push."}

   One field differs. The line above it differs too — `Would push these
   migrations:` against `Applying migration ...` — but it scrolls away, and the
   habit is to read the last line. On 2026-10-01 this migration was reported
   as applied to production twice before it had been — the second time with
   `--dry-run` still on the command line — and both times the database said
   otherwise.

   **`Applying migration <file>...` is the only line that means it happened**,
   and `"dryRun":false` is the only field.

   So do not take the push's own word for it. Two readings that do not depend
   on it:

       supabase migration list --db-url "$PROD_DB_URL"
           -> {"local":"20260930120000","remote":"20260930120000", ...}
              `"remote":""` is local-only, whatever the push said.

       curl "$SUPABASE_URL/rest/v1/events_public?select=<new column>&limit=1"
           -> 200, with the column

   **The API alone is not sufficient.** PostgREST caches the schema, so
   `column ... does not exist` means either "not applied" or "applied, cache
   not reloaded yet" — one answer for two states, which is the shape this file
   calls an instrument that lies quietly. The migration history is read from
   the table and does not pass through PostgREST, so the two together settle
   what neither settles alone.

   Column-level grants are worth a third look, because this schema uses them as
   the whitelist: the column existing and the editor being allowed to write it
   are separate facts, and a migration can land one without the other.

   Finally, a schema change reaching a public view moves `content_checksum`
   even though no content changed — the digest is over each row's full text.
   Counts unchanged and digest moved is the signature; the poller rebuilds
   within ten minutes on it.

   **But not every schema change does, and the two halves are one rule.**
   `20261210120000` added a CHECK constraint: no view recreated, no row text
   altered, so the digest did NOT move and the poller correctly did nothing —
   measured on both sides, 2026-12-10, in the Content model above. So the
   question to ask is not "did the digest move" but "did this migration touch
   a public view's TEXT": appending a column or recreating a view moves it, a
   constraint does not. Reading a non-move here as a failed push sends you
   looking for a migration that applied perfectly.

   **Both halves are now measured on this project, a day apart.**
   `20261211120000` added `tdjs` to `events_public` the next morning:

       checksum before  3852215eb0e9a755045f145c6eadffd1   events=1
       checksum after   dff55e51a57e058cdc1a8c4cf04c4111   events=1
       the poller fired 105 seconds later, well inside its ten minutes

   Digest moved, count unchanged, nothing in the content touched — the
   signature exactly as described, and predicted before the push rather than
   explained after it.

   **A THIRD CASE SHARPENS THE RULE, 2026-12-14.** `20261214140000` added
   `tdjs` to `event_exceptions_public` — a column appended to a public view,
   which by the paragraph above should move the digest. It did not, on either
   project, and that is correct: the digest is `string_agg` over each view's
   row TEXT, and **both projects hold ZERO exceptions**, so that term is
   already the empty string and a new column cannot change it.

   So the question is not "did this touch a public view", and not "does that
   view have rows" either. It is: **does this change the TEXT of the rows that
   term actually produces.** No rows, no text, no movement — whatever the
   schema did.

   Recorded because the migration's own header got it half wrong: it predicted
   correctly for production and then said dev "has rows" and should move. Dev
   has three events and no exceptions at all. The file is applied and is
   therefore not edited; this is the correction.
10. **`public/_redirects` is generated and gitignored.** It comes from
   `events.legacy_slugs` via `scripts/fetch-content.mjs` on every build. Do not
   edit it and do not commit it: the copy on disk is output. It was hand-written
   until 2026-09-19, when it turned out that rejecting the one event it pointed
   at would have failed `verify-build.mjs` check 7 and frozen the site.

11. **Every push to `main` rebuilds the site, including the ones that cannot
   possibly change it.** Three of the five commits on 2026-10-09 touched only
   `AGENTS.md`, `tests/` and `editor/` — none of which the public build reads
   — and each produced a byte-identical deploy, spending the free-tier build
   minutes that the poller's entire design exists to conserve.

   **The filter is a DASHBOARD setting and does not travel with this repo**:
   Worker `nissartango` → **Settings → Build → Build watch paths** (singular
   "Build"; this file said "Builds" until the setting was actually looked
   for). Two fields: *Include paths*, which defaults to `*`, and *Exclude
   paths*, which defaults to empty. To skip documentation commits, leave
   Include at `*` and list the exclusions. Source: Cloudflare's Workers docs,
   "Build watch paths", read 2026-10-09. wrangler's
   config schema has no field for it — checked 2026-10-09 against
   `node_modules/wrangler/config-schema.json`, which knows nothing of
   `watch_paths`, `build_watch` or `watchPaths` — so there is nothing to
   commit and this note is the only record that it exists.

   **Use an EXCLUDE list, never an include list.** They can express the same
   thing and they fail in opposite directions. An exclude list that is wrong
   builds when it need not: wasted minutes. An include list that is wrong does
   NOT build when it should: content silently stops reaching the site, which
   is the exact failure this repo already keeps a separate check for because
   it is so hard to see from outside. A directory nobody has thought about yet
   lands on an exclude list's "build it" side by default, which is the side to
   be wrong on.

   Measured 2026-10-09 — none of these is referenced by `fetch-content.mjs`,
   `verify-build.mjs`, `astro.config.mjs` or anything under `src/`:

       docs/*      editor/*    workers/*   supabase/*
       tests/*     .githooks/* .claude/*
       AGENTS.md   CLAUDE.md   README.md

   **`design/` is NOT on that list and must never be put on it**, however much
   it looks like a folder of source material. `src/layouts/Layout.astro:11`
   does `import wordmark from '../../design/brand/logo-wordmark.svg?raw'` —
   the header wordmark is inlined from that file at build time. Exclude
   `design/` and a logo change deploys nowhere, silently.

   **This changes what gotcha 3's test means.** "built_at has moved" is still
   conclusive proof that a deploy happened. "built_at has NOT moved" was
   already ambiguous, and now has one more innocent explanation: the push
   touched only excluded paths and was correctly skipped. Look at what the
   commit changed before reading a non-move as a fault.

   The semantics above are a CLAIM from Cloudflare's documentation, not a
   measurement of this project — there is no dashboard access from the command
   line. Verify it once, in this order:

       1. push a commit CHANGING ONLY AGENTS.md   -> expect NO new build
       2. push a commit changing src/             -> expect a build, and
                                                     built_at to move

   **`git commit --allow-empty` IS NOT STEP 1**, and this is documented
   behaviour rather than a quirk. Cloudflare bypasses path matching entirely
   and builds anyway when a push event contains **0 file changes** — their
   docs say it in as many words, "in case a user pushes an empty push event to
   trigger a build". Measured here the same day before the doc was read: an
   empty commit rebuilt the site, `built_at` moving to 16:45:58Z. Claim and
   measurement agree, which is the only time a platform claim is worth
   recording as a fact about this project.

   **Two other bypasses, same mechanism, worth knowing before trusting a quiet
   build log**: a push with **3000+ file changes**, or one carrying **20+
   commits**, also skips path matching and builds. So a long-running branch
   merged back will build whatever the exclude list says.

   **Wildcards go at the START or END of a rule only** — `docs/*` is valid,
   `**/thing` is not. Evaluation order is: excluded paths are dropped first,
   whatever remains is matched against the includes, and a build is triggered
   only if something survives both.

   **The fields take CHIPS, not text**, and this is what actually went wrong
   on 2026-10-09. The panel was filled in and the exclude list was still
   empty: typing into *Exclude paths* without committing each entry — Enter,
   or a comma — leaves text that disappears on blur, and the grey
   `node_modules/**, .git/` sitting in the box is PLACEHOLDER, not a value.
   Two builds and a wrong diagnosis went on the theory that the filter was set
   and broken, when nothing had been saved. A saved entry looks like the `*`
   in *Include paths*: a chip with an `×`. Reload the page before believing
   it.

   **Step 1 passed 2026-10-10** once the chips were really there: `b74c15a`,
   changing only `AGENTS.md`, produced no build in eight minutes.

   **Step 2 passed 2026-10-10**: `5927227`, changing one file under `src/`,
   built within three minutes. Both directions are now proven — excluded paths
   are skipped, `src/` is not — so the filter can be trusted and this gotcha is
   a record rather than a warning.

   Keep the asymmetry in mind if it is ever widened. If the exclude list grows
   to swallow something it should not, CONTENT still reaches the site: the
   poller compares checksums every ten minutes and fires the deploy hook, which
   is not a git push and is not path-filtered. CODE has no such backstop, which
   is why step 2 is the half worth re-running after any change to the list.

   One consequence worth naming: excluding `tests/*` loses nothing because the
   build never ran `npm test` — it runs `build` then `verify:build`. There is
   no CI in this repo at all. The filter does not make that worse; it does
   make it easier to forget.

12. **A trigger that writes to ANOTHER table carries the CALLER's privileges.**
   So a deliberately withheld column and a trigger that writes it are a
   contradiction that compiles, deploys, passes every test here, and then
   fails in production as a permission error naming a table the caller never
   wrote to.

   Measured 2026-12-08 on both projects, by the check that now exists because
   of it (`grants_check.sql` 14):

       before   invoker/owner-may-write     dev and prod
       after    definer/owner-may-write     dev and prod

   What happened: `t30_event_exceptions_flag_parent` fires on
   `event_exceptions` and does a REAL statement against another table —
   `update public.events set needs_review = true`. The function was created
   INVOKER, so that UPDATE was privilege-checked as `authenticated`, to whom
   `needs_review` is refused on purpose (`20260828190100`, whose own comment
   says "set by trigger, cleared by mark_reviewed"). The trigger asked for
   exactly the one column the schema spends a paragraph withholding. An
   organizer reported it on 2026-12-08; it had been broken since 2026-08-28,
   and `20261208120000` fixes it with `security definer`.

   **The error message points at the wrong thing, and that is the signature.**

       Refusé : permission denied for table events

   `events` is named while the write was to `event_exceptions`. Worth reading
   twice, because a GRANT failure and an RLS failure look nothing alike once
   you know: **RLS returns no rows; a grant says "permission denied for
   table".** Reading this one as row security sends you to the policies, which
   are correct, and the policies are where you will stay.

   **"The sibling trigger does the same thing and is fine" is not evidence.**
   `events_flag_review()` writes `needs_review` too and needed none of this:
   it assigns to `NEW` in a BEFORE trigger, which is not a statement and
   carries no privilege check at all. Only a trigger reaching ACROSS to
   another table does. The two look identical in a diff and are governed by
   different rules.

   **Being the admin does not reveal it.** `is_admin()` widens ROW reach; it
   is not a different role and holds no extra column privileges. The
   maintainer is `authenticated` too and was refused identically — for three
   and a half months, without noticing, because there are two cancellation
   paths and only one was broken: cancelling a whole event writes
   `cancelled_at`, which IS a granted column, so the feature looked fine.

   **Nothing in the suite caught it because every exception row in
   `supabase/tests/` is inserted as `postgres` while seeding.** Not one insert
   ran as `authenticated`, so 150 in-database assertions stepped over it. A
   test that only ever writes as the owner cannot see a caller's grant.

   **The HTTP half was not watching either, and that is its own lesson.**
   Measured 2026-12-08, running `prove-rls.sh` for the first time since
   2026-09-22: it was still POSTing `events.type`, which `20261001140000`
   dropped on 2026-10-01. Of the 42 proofs it advertised, **37 ran, 3 were
   RED, 5 were silently SKIPPED and 1 was green for the wrong reason** — so it
   proved considerably less than its name. The skipped five are the worst of
   it: the failed draft left `DRAFT_ID` empty, so the whole "founding leak,
   end to end" block never executed. The false green was `assert_refused
   "editor cannot set status" '^(400|403)$'`, which accepted the PGRST204
   **400** from the schema-cache miss in place of a permission refusal; the
   pattern is `'^403$'` now. Fixed, it passes **44**.

   Two things to carry out of that. The script's header warns at length that a
   proof passing with a garbage credential proves nothing — it guards the
   credential and did not guard the payload, which is the same hole one
   argument along. And `20261001140000`'s own note says a column is not
   dropped until everything that writes it is found: it found `seed.sql` and
   the four files in `supabase/tests/`, and missed `scripts/`. `rls_tests.sql` now does that insert as an ordinary editor,
   on an APPROVED parent — the status matters, because the trigger's update is
   guarded by `status = 'approved'` while a grant is checked at executor
   startup whatever the WHERE matches, so a pending parent fails identically
   and proves nothing.

   So, when adding or changing a trigger: **the column-level grants are the
   whitelist, and a trigger that crosses tables has to be read against them.**
   The fix is `security definer` with `search_path` pinned — never widening
   the grant, which here would have let an organizer clear their own review
   flag and quietly ended the moderation queue.

   Two things about the check that replaced the guessing. It asserts BOTH
   halves — DEFINER *and* that the owner can write the column — because
   DEFINER owned by a role that also lacks the column is just as broken and
   would read PASS on `prosecdef` alone. And checks 4 and 14 only mean
   anything together: 4 says the column is out of reach, 14 says the trigger
   does not need it to be. Loosen either alone and the other becomes a bug
   report.

   One last instrument, free and already deployed: `build-info.json` carried
   `"exceptions": 0` throughout, which was not a quiet database — it was the
   whole feature never once completing. A count that has never left zero is
   worth a second look at the path that is supposed to raise it.

## Branches, and what actually deploys

**`main` is the production branch, and pushing to it is a deploy.** Everything
through 2026-10-12 was committed straight to `main`, which was fine for a
one-maintainer site where the last good build stays up — but it means design
experiments are live the moment they are pushed.

    main      pushing deploys to nissartango.fr
    design    pushing deploys nothing

`design` exists from 2026-10-12 for work that should not be visible until it is
wanted. Merge it into `main` when it is.

**The first such merge happened the same day**, 9 commits fast-forwarded onto
`main` and deployed as `3601ecc`, `built_at` moving 16:38:49Z -> 21:50:42Z. It
is worth recording how it is done, because the branch only pays for itself if
the merge is boring:

    git checkout main && git pull --ff-only
    git merge --ff-only design && git push

`--ff-only` twice is deliberate. If `main` has moved, both fail loudly instead
of quietly producing a merge commit nobody chose — and `design` is only ever
ahead of `main`, so a fast-forward is the honest shape of this history.

**`origin/main` and the deployed commit are not the same thing**, and this merge
showed it: the push read `974b441..3601ecc` while the live site was still
serving `7b7dbad`. Nothing was wrong. `974b441` was a docs-only commit that the
build watch paths of gotcha 11 correctly skipped, so git had moved two commits
further than Cloudflare. **Compare a deploy against `build-info.json`, never
against `git log`.**

**Only the production branch builds.** Cloudflare's own words: "commits made on
the production branch produce a production build", and the branch is set at
Settings → Build → **Branch control**, defaulting to the repository's default
branch. Measured here the same day: pushing `design` left `built_at` and the
deployed commit unchanged.

**Do NOT enable preview builds just to get a URL.** The checkbox is on that
same panel, but this Worker was connected to Builds before Worker Previews
existed, so turning them on requires a one-time migration that Cloudflare's
docs state **cannot be reversed** — previews stop using production settings and
need their own variables, secrets and bindings configured. There is no reason
to pay that for this project: `npm run build:snapshot && npm run preview`
shows the real thing on localhost, and `npm run preview:fake` fills it with a
realistic agenda first. Reach for previews only if somebody who is not at this
laptop has to look at a branch.

**The local dev server is not a staging site**, and reading it as one is the
mistake worth naming here. It shows CODE you have not pushed and CONTENT that
is fake; the live site shows pushed code and real content. Those are two
different axes, and on 2026-10-12 the design had been live for days while the
fake events had never left the laptop.

## Outstanding

**Unverified from the last round:**
- ~~Confirm no stray `image=` text renders on event pages~~ — **DONE
  2026-09-26.** Zero occurrences of `image=` in the visible text of a page that
  actually HAS an image, which is the only state in which it could have failed.
- ~~Decide what `image_path` / `image_file` resolve to~~ — **ANSWERED
  2026-09-26**, and the answer was "they already resolve": Supabase Storage →
  `src/assets/events` → Astro. See the media decision above. The open question
  was never the design; it was that the design had been built and the note not
  updated.
- ~~Confirm organizer social links render on event detail~~ — **DONE
  2026-10-01**, and it had been unverifiABLE rather than unverified: no
  organizer held a handle, so there was nothing for the template to render and
  no outcome that distinguished "works" from "silently drops it". Measured in
  the built page once Nissartango had all three:

      Site       https://tango-guinguette.com/
      Instagram  https://instagram.com/bicilonga
      Facebook   https://facebook.com/bicilonga
      TikTok     https://tiktok.com/@bicilonga

  TikTok's `@` is in the prefix `socialLinks()` builds and NOT in the stored
  handle, which is the one asymmetry among the three and the one a copied
  profile URL gets wrong.

  Filling those three fields is also what found the next item: every one of
  them was first filled with a URL, and the refusal said the same thing three
  times.

**Next up:**
1. **Add real events. STILL THE BOTTLENECK, and the most important line in
   this file.** Measured 2026-10-12 against production: `public.events` holds
   **two** rows, both `approved`, nothing pending or rejected. The live agenda
   therefore shows two rows which are the SAME event — a weekly milonga, and
   its own cancellation in "À venir" — so the first thing a visitor reads is
   something that is not happening.

   **Re-measured 2026-12-10, and the agenda is now ONE event**, not two: a
   single `approved` row, `MILONGA LA LOCA`, owned by Ka & Jeff. Nothing
   pending, nothing rejected — read from `public.events` and not from
   `events_public`, so that covers all three statuses. `organizers` held four,
   and **holds THREE since 2026-12-11** — the Bicilonga row was deleted; see
   the third blocker below.

   **THREE THINGS BLOCK OR BITE THE MOMENT SOMEBODY STARTS ENTERING EVENTS**,
   all measured 2026-12-10 and none of them visible from the site:

   - **Nissartango's three social handles are Bicilonga's**, and its website is
     `tango-guinguette.com`:

         Nissartango  site=https://tango-guinguette.com/
                      ig=bicilonga  fb=bicilonga  tt=bicilonga

     Invisible TODAY, and that is the trap: Nissartango owns no event, so
     nothing renders them. The live event belongs to Ka & Jeff and correctly
     shows `kajefftango` / `tangonicekajeff` — confirmed in the served HTML.
     These three were filled on 2026-10-01 to prove the template renders them
     (see the struck item above, which records them as Nissartango's); the
     proof worked and the test data stayed. The first Nissartango event
     published will link a reader to another organizer's Instagram.

   - **Chantal has no members at all**, so she does not appear in the event
     form's organizer menu — not even for the admin. See item 7, whose claim
     about this biting nobody is corrected there.

         Ka & Jeff   1 member      Chantal     0 members
         Nissartango 1 member

     This read "Chantal AND BICILONGA" until 2026-12-11, when Bicilonga was
     deleted. It is now one organizer of three that the form cannot reach
     rather than two of four: the defect is unchanged and the sample smaller.

   - ~~**The Bicilonga organizer row outlived its events.**~~ **DELETED
     2026-12-11**, with zero events and zero members. `organizers` carries no
     delete grant to `authenticated` by design, so the row went by SQL. WHEN
     its events went is still not recorded and cannot be recovered — a deleted
     row leaves no trace — so the only honest statement remains that they were
     gone by the time production was read on 2026-12-10.

     **THE ORDER IS FORCED BY THE FOREIGN KEYS, not by prudence:**

         organizer_members.organizer_id   on delete cascade    -> goes by itself
         events.organizer_id              on delete RESTRICT   -> events FIRST
         event_exceptions.event_id        on delete cascade    -> goes by itself

     So the organizer before its events raises 23503 naming
     `events_organizer_id_fkey`. A clean failure, and the reason the sequence
     has only two statements worth writing: delete the events, delete the
     organizer, then RE-READ. Not three, and never a `begin`/`rollback` around
     them — see the instruments list.

     **ITS FLYER IS NO LONGER A SUPPOSITION, AND THERE ARE THREE.** This
     paragraph said the orphan was "presumably still" in the bucket. Measured
     2026-12-11: `event-images` holds FOUR objects, of which exactly ONE
     belongs to an event that exists.

         40456aef…/a3de23da…  bicilonga        54636 B   orphan
         9174c38e…/41ce3e3b…  ka-et-jeff       80480 B   LIVE
         9ce3802d…/d227b7f0…  nissartango      39214 B   orphan
         b2e19ec1…/288d684f…  (no such row)    39214 B   orphan

     Two readings that agree — `storage.objects` over SQL and
     `supabase storage ls` — so the inventory is settled rather than claimed.
     The last prefix matches no organizer row at all, so a deleted organizer
     has already walked off with the only key to its folder once before.

     **Capture `image_path` AND the organizer id before deleting anything.**
     They are the only route back to the folder, storage has no cascade, and
     both become unrecoverable at the moment the rows go.

     ~~**STILL NOT CLEANED UP**~~ — **CLEANED UP THE SAME DAY**, from the
     dashboard, because `supabase storage rm` is a silent no-op in CLI 2.116.0
     (see the instruments list). The bucket now holds ONE object: Ka & Jeff's
     live flyer, 80480 B, read both ways and agreeing. The table above is the
     inventory of the moment it was measured, not of the bucket today.

     **The dashboard was the right tool and the CLI was not**, which is worth
     one line because this file otherwise says schema never goes through the
     dashboard. That rule is about MIGRATIONS — versioned, replayable,
     reviewable. Deleting three stray objects from a bucket is none of those
     things: there is nothing to version, and the only alternative on offer
     was a production `service_role` key in a chat transcript.

   None of the three is written down anywhere else. They were found by reading
   production while answering "add real events", which is the honest order:
   the bottleneck is not the form, it is the rows behind it — four when they
   were found, three since Bicilonga went.

   This entry used to say "~~DONE 2026-10-01, 11 events by 3 organizers~~" and
   listed two fixes owed on **Bicilonga** and **Milonga de Cécile**. Neither
   event exists any more: the 11 were the maintainer's own test data and were
   deleted on 2026-10-02. The note survived the content it described by ten
   days, which is this file's recurring failure in its purest form — a
   to-do list for rows that are gone.

   What those 11 did establish is still worth keeping, because it says where
   to spend the next few rather than chasing volume: nothing then covered
   `monthly` or `biweekly`, no `festival`, no `signup_url` at all, 10 of 11
   were in Nice, and **no organizer held a social handle**. Of those, only the
   social handles have since been fixed (Nissartango has all three). The rest
   are still gaps.

   `scripts/preview-events.mjs` covers every one of those shapes with FAKE
   data, which is how the design was finished — but a fixture cannot make the
   site useful, and nothing in this repo can. The cheap test named in item 7
   is the actual next move: invite El Gato Tanguero and Rosa Gervasi, point
   them at `/aide/`, and find out whether organizers will self-serve or
   whether curation is the product.
2. ~~One column holds two axes: format and dance style.~~ — **DONE
   2026-10-01.** `formats text[]` replaced `type`, `soiree` was added, and the
   old column and its enum are dropped. See the Content model above for what it
   is now and why.

   Three things that migration taught, kept because each cost something:

   - `create or replace view` cannot drop a column, and a RECREATED view in
     `public` is subject to Supabase's default ALL grant to anon. events_public
     is auto-updatable and runs `security_invoker = false` by design, so a
     recreate that omits the `revoke all` hands anon INSERT through a view that
     bypasses RLS. `20261001140000` does the revoke; `rls_tests.sql` proves the
     result (`anon cannot write through events_public -> refused`).
   - `events_flag_review()` compares the content columns BY NAME in plpgsql, so
     dropping one leaves a trigger that raises `record "new" has no field
     "type"` on the next edit. Found by the local suite's seed insert failing,
     not by reading. Fixing it also revealed that `payment_methods` had never
     been added to that comparison since 2026-09-30 — so changing how an event
     may be paid for did not flag it for review.
   - `supabase/seed.sql` and the four files in `supabase/tests/` insert events
     by column name too. 18 literals and 17 column references, in four files.
     A column is not dropped until everything that writes it is found.
3. Convert `organizer` city/name free-text drift to selects once real values exist
4. ~~Past-event archive~~ — **DONE 2026-09-26.** `/archives/`, grouped by year,
   newest first.

   This line said past events "vanish entirely". They did not: their pages were
   built, live and in the sitemap. What vanished was any route TO them — four
   of five event pages were linked from nowhere, reachable only from a search
   result or a saved link. Worth the distinction, because it changed the fix
   from "keep the pages" to "list them".

   The agenda and the archive are now complementary BY CONSTRUCTION —
   `partition()` in `src/lib/occurrences.js` defines archived as "produced no
   listed occurrence", so no event can fall between them. `verify-build.mjs`
   check 8b fails the build if any event page is unreachable from either.
5. Month grouping and FORMAT filtering (needed around 30-40 events). `formats`
   is an array, so a filter matches on ANY of an event's formats — a class
   followed by dancing belongs under both Cours and Soirée.
6. English pages (`/en/`) — UI and practical pages only
7. Event submission for other organizers, so I'm the editor rather than the
   data-entry clerk. **PARTLY DONE 2026-10-03**, and the part that was done is
   the part that was actually costing time.

   Measured first: the event form had worked all along — a member creates a
   `pending` event and the queue publishes it. The bottleneck was *becoming a
   member*, which cost three SQL statements and a dashboard lookup per person,
   because `organizer_members.user_id` references `auth.users` and PostgREST
   cannot see that schema. `20261003120000` adds two SECURITY DEFINER
   functions, and the organizer page grew a **Membres** section: an owner adds
   somebody by email, sees who is on the organizer, and removes them.

   Removal got no function: `authenticated` has had DELETE on
   `organizer_members` since the start under `members_owner_write`, and the
   listing supplies the uid.

   **The person must already have an ACCOUNT**, and they cannot make one
   themselves. This was written on 2026-10-03 as "they must have signed in
   once", which was wrong and was found the same day by rehearsing the flow:
   `requestLink()` in `editor/public/auth.js` sends `create_user: false`, so
   asking for a magic link with an unknown address returns

       Signups not allowed for otp

   That is OUR code and a deliberate one — its comment says a sign-up "is a
   decision with a moderation consequence… and it does not belong behind an
   email field on a page anyone can open". The project-level setting is not the
   cause: production reads `disable_signup: false`.

   So the flow is: **dashboard → Authentication → Users → Invite user**, then
   Membres → add by email. `NT006` is raised when the address has no account,
   so the editor can say so — but the fix for it is an invitation, not "sign in
   and try again".

   The pending-invite design was declined that morning in favour of "tell them
   to sign in first". That comparison was void: the alternative did not exist.
   Reopen it on its merits if onboarding ever happens more than a few times.

   **`myOrganizers()` answers "organizers I may create EVENTS for"**, and the
   organizer page uses the same list for "organizers I may administer". Those
   are different questions: an admin who is not a member of an organizer can
   edit it (`organizers_admin_all`) but will not see it listed, and must reach
   it by its `/organizer/?id=…` URL. Left that way on 2026-10-03, deliberately
   — the maintainer was then a member of every organizer there was, so it bit
   nobody, and splitting the two means a second query plus a role check for a
   case that did not exist yet.

   **THAT PREMISE EXPIRED, measured 2026-12-10: two of the four organizers
   have no members at all** — Chantal and Bicilonga, both at zero. **Bicilonga
   was deleted on 2026-12-11, so it is one of three now**, which lowers the
   count and settles nothing: the case
   that "does not exist yet" exists now, and the admin cannot pick Chantal in
   the event form's organizer menu however much RLS would let him write her
   row. The cheap fix is a membership row, not the split; the split is still
   the right call and is still not urgent. What has changed is that this
   paragraph can no longer be read as "nobody is affected" — it is "nobody is
   affected as long as every organizer has a member", and nothing enforces
   that.

   A claim of the form "it bites nobody because X" is a measurement with an
   expiry date, and this one lapsed without a word for an unknown length of
   time; `organizer_members` is one query away. It became visible that day: the list used to be
   unfiltered and RLS's `or is_admin()` showed an admin every organizer through
   OTHER people's membership rows, which was also what made the same organizer
   appear once per member.

   THE COUNT THAT USED TO SIT IN THAT SENTENCE IS GONE, and how it went is the
   point. It said "all three"; on 2026-12-08 it was "corrected" to TWO from a
   five-day-old local `data/snapshot.json` while production actually held
   THREE — wrong, then wrong again, inside the file that keeps a list of
   instruments that lie quietly. A stale snapshot on disk is one of them: it
   parses, it answers, and nothing about it says when it was fetched. The
   premise here is the MEMBERSHIP; the number never carried any of the
   argument, so it is deleted rather than measured a third time.

   STILL NOT BUILT, deliberately: self-serve organizer registration, and a
   public form needing no account. Both optimise a funnel with no traffic — no
   organizer other than me has used the editor. The cheap test is to onboard El
   Gato Tanguero and Rosa Gervasi with what exists; if they use it, build more,
   and if they would rather send a flyer by WhatsApp then the honest answer is
   that curation IS the product and the clerk work stays.

   Two things to re-read before reopening it. `wrangler.jsonc` deliberately has
   no `main`, so the public site has no runtime code path to Supabase and the
   editor is a **separate deployment** — a public form needs a service key and
   therefore a Worker. And `20261003120000`'s header explains why
   `add_organizer_member` is an email oracle and why that is bounded rather
   than removed; a public signup flow changes that calculus.
8. ~~Pin Node version~~ — **DONE 2026-09-26.** `.node-version` and `.nvmrc`
   both say `22.23.2`, `engines` is `>=22.12.0 <23`, and
   `tests/node-version.test.js` binds the three so they cannot drift.

   22.23.2 because Cloudflare's build image PREINSTALLS it (their build-image
   docs, checked 2026-09-26) while defaulting to 24.18.0 — so the pin costs no
   download and puts CI on the version this project is actually developed and
   tested on. Pinning to 24 would have meant shipping from a version nobody
   here had run a build on.

   `build-info.json` now reports `node`, which is the only way to confirm from
   outside that the pin took: a deploy still saying v24.18.0 means the file is
   not being read.
9. ~~Redirect `www` to the naked domain~~ — **DONE 2026-09-26**, with a
   Cloudflare **Redirect Rule**. Measured from outside:

       /                          301 -> https://nissartango.fr/
       /archives/                 301 -> https://nissartango.fr/archives/
       /evenements/<slug>/        301 -> https://nissartango.fr/evenements/<slug>/
       /?utm_source=flyer&x=1     301 -> https://nissartango.fr/?utm_source=flyer&x=1

   One hop to a 200, path and query preserved, and the naked domain still 200s.

   **`public/_redirects` cannot do this.** Cloudflare's static-asset redirects
   documentation lists "Domain-level redirects" as NOT supported and defines
   `source` as a file path. `_redirects` was the obvious first guess and was
   checked against the docs before anything was written, which is the only
   reason it was not tried and quietly left half-working.

   **A Redirect Rule fires even though `www` is still a Worker custom domain.**
   Recorded here as a CLAIM from Cloudflare's docs — requests handled by
   Workers "will not suppress actions from modern Rules features" — and then
   measured on this zone, which is what promotes it to a fact about this
   project. So `wrangler.jsonc` keeps both routes and www keeps resolving;
   nothing had to be removed.

   That ordering matters if it is ever revisited: wrangler provisioned www's
   DNS record, so deleting the route would take www from a working 301 to not
   resolving at all. Add or change the rule first; touch the route second, if
   ever.

   Re-check with:

       curl -sS -o /dev/null -D- --max-redirs 0 https://www.nissartango.fr/ \
         | tr -d '\r' | grep -i '^location'
10. Listings on tango aggregators + Google Business Profile — the site won't
   generate its own audience
11. **The design system — all five stages done**, 2026-10-09. `docs/DESIGN.md` is
   the spec. `src/styles/tokens.css` is now the only place a design value may
   be written down, both deployments read the same copy of it, and
   `tests/design-tokens.test.js` refuses a literal colour outside a token
   definition, a font-size off the scale, and a `var(--x)` that nothing
   defines. That last one was not hypothetical: `--bad` and `--surface` were
   being used by pages and defined nowhere, so the archive's "Annulé"
   silently rendered in inherited ink.

   Reconciling the two palettes also turned up a live accessibility bug in
   the editor, unrelated to the refactor and older than it: `.btn-danger`
   set a white label over `--bad`, which flips to a light pink `#e79a9a` in
   dark mode — 2.21:1, on "Oui, supprimer définitivement", the one button
   with no undo. It now uses `--bad-fg`, which flips to ink at 8.17:1. Light
   mode is unchanged at 8.19:1.

   Every item below is now done; they are kept struck rather than deleted
   because several of them record WHY, and because the list is also the
   evidence that the stages happened in the order they claim.

   The remaining open thing is small and is at the end.

   - ~~The favicon and the social card still carry the old maroon.~~ **DONE
     2026-10-09.** Both generators now READ `design/brand/` instead of
     carrying their own copy of the mark and the accent, so the logo has one
     definition and regenerating after a change to it needs no edit in
     `scripts/`. `#a01b2e` no longer appears anywhere in this repo.

     The social card's brand lettering is now OUTLINES rather than <text>,
     which was not the plan but turned out to matter: measured the same day,
     librsvg draws text but does not honour `font-family` AT ALL — Times and
     Helvetica come back identical in metrics. So the named font stack the
     card had always carried was decorative, and the wordmark was being set
     in whatever the renderer happened to pick. The description line is
     still <text>, deliberately: it is prose, and og:description carries the
     same words to anything reading markup rather than pixels.

     Still untested: nothing asserts that the committed icons match
     `design/brand/`. The `rx="26"` the iOS icon depends on IS asserted, in
     `make-favicon.mjs` itself, because a silent no-op there produces a
     double-masked icon and no error.
   - ~~The editor's type is not on the scale.~~ **DONE 2026-10-09.** 26
     declarations across twelve distinct values between 0.72 and 1.35rem are
     now five tokens. `tests/design-tokens.test.js` covers BOTH deployments.

     **This entry used to say the conversion "moves its body from 13.6px to
     16px and relayouts five working pages", and that was simply wrong.** The
     editor's body has been 16px since it was written — `font: 16px/1.6` on
     line 46 of the original. 13.6px (0.85rem) was its most common OVERRIDE,
     not its body. The error made the job look more expensive than it was,
     which is the direction that keeps work from being done.

     One token is the editor's own: **`--text-ui`, 14px**, beside
     `--weight-ui`. The public ramp steps 11 → 16 → 19 because a reading page
     needs nothing between; a form of field labels, hints, inline errors and
     small buttons needs exactly that, and eleven of the editor's ad-hoc
     values lived there.

     Two exemptions, both reasoned rather than inherited:

       - **`em`** — `.guide code` is `0.9em` because monospace set at the same
         pixel size reads larger than the proportional text around it. That is
         a RATIO to its surroundings, not a point on a scale, and no rem token
         could express it.
       - **SVG presentation attributes.** The guide's diagram sets
         `font-size="11.5"` and friends as attributes, which have no colon and
         so escaped the rule entirely until this was looked at. They stay.
         An SVG with a viewBox scales as a whole, and text in USER UNITS
         scales with it; a rem value would stay fixed while the boxes and
         arrows shrank, and the labels would burst out of the shapes they
         label. What is asserted instead is that none of them carries a unit,
         because a unit is exactly what would pin one and break that.

     Its WEIGHT is settled, though, and differs from the site's on purpose.
     The editor sets its body in 400 via `--weight-ui`, declared in its own
     token block beside `--card`: one weight at every size is the reference's
     editorial signature and belongs on the public site, while in a dense form
     of labels, inputs and status chips it reads heavy. Declared there rather
     than by redefining `--weight`, because two values behind one name is the
     failure the shared file exists to end.

     Two things that only showed up by looking at the running editor:

       - it already had a `font-weight: 400` rule, and with only 500 and 600
         shipped the browser had been quietly rendering it in the 500 face.
         Setting the body to 400 without adding the face would have changed
         nothing at all.
       - its h1/h2 set no weight, so they inherited the browser's `bold` =
         700. Fine while it used a system font with a real 700, and silently
         not fine from the moment Inter was self-hosted without one — the
         browser matched 700 down to the 600 face. They now declare
         `--weight-strong`, which is a face that exists. Same pixels, no
         guessing.

     Inter 400 therefore ships to BOTH deployments: one generated fonts.css
     and one verbatim copy beats two that drift. Measured — the public site
     fetches only the 500; 400 and 600 stay `unloaded` there. 24KB of storage,
     zero bytes of transfer.

     **INTER NO LONGER SHIPS ANYWHERE** — two families replaced it on
     2026-10-12, see the stage 5 entry below. The reasoning in this item did
     not age: one generated `fonts.css` copied verbatim to both deployments is
     still how it works, the editor still sets its body in 400 through
     `--weight-ui`, and the per-face `@font-face` is still why an unused weight
     costs nothing. Only the family name is dead.
   - ~~The shell is 64rem and that is not a measured result.~~ **SETTLED in
     stage 4 below at 64rem, then RE-SETTLED at 75rem on 2026-10-12** when the
     row grew a third column and every size went up a notch. The original
     measurement was honest and its conclusion still expired: it was taken on
     a two-column row at the old sizes. Re-render the fixture after a change
     of that kind instead of carrying the old answer across it.
   - ~~A cancellation has no tag element.~~ **DONE in stage 4 below.**
     **ANNULÉ** is a tracked uppercase stamp in ink with the note muted beside
     it — marked by case rather than by colour, because the accent is already
     spent on the eyebrow two lines above.
   - ~~Inter is not self-hosted.~~ **DONE in stage 5 below** — though what is
     self-hosted is no longer Inter. Two families, seven faces, one latin
     subset each, served by both deployments from `/fonts/`.
   - ~~Stage 3, the shell.~~ **DONE.** The wordmark is INLINED SVG, not an
     `<img>`, because its two ink paths are `currentColor` while the ART keeps
     its literal orange — one file that follows light and dark with no second
     asset and no JavaScript, which an `<img>` cannot do. It is imported
     `?raw` from `design/brand/`, so the logo still has exactly one definition
     and the two generator scripts read the same file.

     Navigation exists for the first time: `src/data/nav.ts`, one array.
     Adding Blog is a line there. Entries carry a trailing slash because
     verify-build check 8 fails on an emitted URL that would 301 — the right
     way round. `isCurrent` is an EXACT match, not a prefix: an event page
     belongs to the agenda or to the archive depending on whether it has
     happened, the layout cannot know which, so no entry is marked on one.

     Prose styling (`.prose`) is defined for the blog and articles that are
     coming, and applied to organizer event descriptions today. HONEST LIMIT:
     both production bodies are plain paragraphs, so `p` is all that real
     content exercises.

   - ~~Stage 4, the agenda row.~~ **DONE**, and the way it was decided matters
     more than what was decided. With two events in the database the row could
     not be judged at all, so a synthetic agenda was generated into
     `data/snapshot.preview.json`, pointed at with `data/.snapshot-current`
     and rendered.

     **That is now a committed tool rather than something to retype**, after
     being written by hand into gitignored scratch twice:

         npm run preview:fake     # a fake agenda, local only
         npm run build:snapshot && npm run preview
         npm run preview:real     # back to the real two events

     It covers the things that each render differently — every format and two
     combinations, all four recurrences, a multi-day event, a cancelled date
     and a moved one, free/full/member/noted prices, a signup link, teachers,
     an event crossing midnight, one with no duration, rich prose, and a past
     event so `/archives/` is not empty. Dates are RELATIVE to today, because
     the hand-written versions hard-coded October and would have quietly become
     an archive fixture a month later.

     ~~It cannot cover flyers.~~ **It has covered them since 2026-10-12**, by
     writing drab placeholder JPEGs into `src/assets/events/` under exactly the
     name fetch-content would give them, so the fixture satisfies the real
     pipeline instead of going round it. They are PLACEHOLDERS: they prove the
     layout, the crop and the srcset, and say nothing about how a real flyer --
     usually portrait, usually dense with type -- survives a square crop. That
     still needs a real upload. This paragraph claimed the opposite for five
     days after the feature shipped.

     **It no longer borrows a real event, as of 2026-10-17.** The base row every
     fake event was spread from used to be `real.events[0]`, and the script
     threw `the real snapshot has no events to use as a template` without one --
     so emptying the agenda on 2026-10-15 broke the only tool for designing an
     agenda, on the day the site had the least content to look at. A fixture
     that exists to replace real content must not depend on it. The base row is
     written down in the script, which is also what made `payment_methods`
     coverable: every event had inherited production's first row's methods, so
     all seventeen said the same thing and `paymentSummary()`'s "the organizer
     did not say" branch was never rendered here.

     ORGANIZERS are still borrowed, deliberately -- the real names, slugs and
     handles are worth having -- but the three the fixture names are topped up
     with stand-ins when the snapshot holds fewer. Production held exactly three
     on 2026-10-17, so `org[2]` worked by accident; one deletion would have
     written `organizer_id: undefined` and failed in `src/content.config.ts`
     with an error about the SCHEMA rather than about the fixture. Proven by
     running the script against a snapshot with zero events AND zero
     organizers: 17 events, 3 stand-ins, 19 pages, all 14 `verify:build`
     checks.

     **Nothing it writes can reach production**, structurally rather than
     carefully: it writes only `snapshot.preview.json` and the pointer and
     checks the real file's md5 afterwards (`tests/snapshot-safety.test.js`
     asserts both); every snapshot file and the pointer are gitignored; and
     Cloudflare's build command is `npm run build`, which fetches from Supabase
     and REWRITES the pointer. Running `npm run build` locally resets it too,
     so the state is self-healing rather than something to remember.

     It immediately showed a defect nobody had named: **a three-day festival
     filled three byte-identical rows**, and a two-day workshop two. So
     `runs()` in `src/lib/occurrences.js` folds the dates of one non-recurring
     event into ONE row carrying a range, written by `dateRangeLabel()` in
     `src/lib/span.js` — "du samedi 14 au lundi 16 novembre 2026", shared month
     and year said once.

     This overturns half of a documented decision. `sections()`' comment said a
     multi-day workshop's dates are "few, and each is worth a row", and its
     test asserts every date reaches the stream. That test still passes and
     still means what it meant: every date IS news. How many ROWS they are owed
     turned out to be a different question, which is why `runs()` is a second
     function rather than an edit to `sections()` with its test rewritten to
     match.

     **An exceptional date of a SERIES is never folded.** It is in the stream
     for one reason — "pas de milonga à la Casita ce jeudi" — and two cancelled
     weeks collapsed into "du 22 au 29" would claim something nobody cancelled.
     Asserted.

     Also: a cancellation now has a tag element. **ANNULÉ** as a tracked
     uppercase stamp in ink, note muted beside it — marked by case rather than
     by colour, because the accent is already spent on the eyebrow two lines
     above and a second warm colour muddied against it.

     And the shell width was SETTLED at 64rem here — at two rows the hairlines
     ran ~150px past the longest title and it looked sparse; at sixteen it read
     correctly, so the sparseness was an artifact of the sample. **It is 75rem
     since 2026-10-12**, because that answer described a two-column row at the
     old type sizes and the row now has three columns. Kept rather than
     overwritten: the method was right and only the number aged.

   - ~~Stage 5, the font.~~ **DONE, and then SUPERSEDED on 2026-10-12.**
     Stage 5 self-hosted **Inter** as the single family. There are now **two**,
     and Inter is gone from both deployments:

         --font-display   Space Grotesk    masthead, section headings, row
                                           dates, venues, titles, card titles
         --font-body      IBM Plex Sans    prose, meta, everything else

     `scripts/make-fonts.mjs` takes a FAMILIES list and copies 7 woff2 files
     out of `@fontsource/ibm-plex-sans` and `@fontsource/space-grotesk` (both
     devDependencies, SIL OFL, there only to refresh them) into
     `public/fonts/` AND `editor/public/fonts/`, generating one `fonts.css`
     copied verbatim to both. 144KB on disk; a page fetches three faces.

     The editor still needs its own copy because it sends `default-src 'self'`
     with no font-src, so a font from nissartango.fr would be blocked there —
     the fix for that is a copy, not a widened policy. That half of stage 5
     has not aged.

     **`@fontsource/inter` is STILL in devDependencies and nothing reads it.**
     `make-fonts.mjs` no longer names it and no `@font-face` mentions Inter.
     It is 0 bytes of transfer and a trap for the next reader, who will see
     the dependency and believe the paragraph above it used to say.

     **TWO faces are preloaded, not one** — `ibm-plex-sans-400` and
     `space-grotesk-500`, because the first paint needs both the body and the
     masthead. The other five have their own `@font-face` and are not fetched
     on a page that does not use them.

     One asymmetry worth knowing: **IBM Plex Sans ships 400/500/600 and has no
     700; Space Grotesk ships 400/500/700 and has no 600.** The masthead asks
     for `--weight-heavy` (700) and gets a real face because it is in the
     display family. The editor sets its headings in 600 and gets a real face
     because it is in the body family. Swap a family on either and the browser
     silently matches to a weight that exists, which is exactly the failure
     stage 5 recorded for Inter at 700.

     **The latin subset does not carry Ÿ (U+0178)**, which is in latin-ext.
     Accepted — it occurs in French essentially only in all-caps proper nouns
     — and asserted in BOTH directions, so that the day the subset changes,
     the comments claiming this get corrected rather than quietly becoming
     wrong.

     `tests/fonts.test.js` reads only committed files, never `node_modules`,
     so it means the same in CI where the devDependency may not be installed.
     A @font-face naming a missing file falls back silently with nothing
     logged anywhere; that test is the only thing that would notice.

   ~~STILL OPEN: prose styling is defined but barely exercised.~~ **CLOSED
   2026-10-11.** A preview event was given headings, a list, a blockquote and
   bold, and every one of them rendered correctly at the new prose size. The
   risk the note actually named — that everything below `p` was derived from
   the scale and had never been seen against anything — is retired.

   What remains is not a risk, just a fact: no organizer has yet written rich
   prose, so both production bodies are still plain paragraphs. The styling
   works; nothing is using it.

   **The type scale was corrected on 2026-10-11** after the reference was
   re-read. The first pass had taken Art In DUMBO's step SIZES and assigned
   them to smaller roles than the reference does — 19px row titles where its
   list row sets 22, an 11px eyebrow where its inline tags are 16, 16px prose
   where its body paragraphs are 22-27, and two line heights where it has
   seven. The sizes were its; the typography was not. See docs/DESIGN.md §2,
   which now also records the one deliberate divergence: section labels are 16
   and not its caption 10, because the reference's exhibitions page is a single
   undivided table and its caption size was never asked to carry a section
   boundary. Taking a number without its role is the mistake being corrected;
   copying caption there would have repeated it one step lower.


## How I'd like to work

Be objective and disagree with me when I'm wrong. Point out design problems
before writing code. I'll paste build logs and file contents; tell me exactly
what to change rather than having me experiment.

### Never write a file you have not read in this session

Twice an agent working from a cloud container appended to `.gitignore` using a
copy that did not exist on its side, and shipped a file containing only the
appended block — deleting the rules that keep `.env`, `dist/` and
`node_modules/` out of git. Neither time was it forgetfulness. Both times the
agent could not see this repo's copy and wrote anyway.

So: **no whole-file write to a path whose current contents you have not read in
this session.** "I know what's in it" is the failure, not the fix.

For an addition to a file you cannot read — `.gitignore`, `.env`, anything
outside a connected folder — hand me the lines to paste. When you *can* read
it, edit in place where it lives (a `python` read-modify-write over the real
file) rather than shipping a whole file over it, and show me the diff.

This matters most for files whose job is to prevent something. A clobbered
`.gitignore` looks like nothing until a secret is committed.

**And verify after writing, not only read before.** A third incident had a
different cause and the same shape: a test created a zero-byte
`supabase/tests/grants_check.sql` in the agent's container because an `mv` that
was meant to stash the real file failed silently — `2>/dev/null` on a file that
was never there — and the `touch` after it created an empty one. Nothing was
overwritten and nothing was assumed; a command just did not do what it looked
like it did.

So after any file operation — write, move, delete, unpack, patch — check the
result: does the file exist, is it a plausible size, does it still contain the
markers it should. `wc -c`, `wc -l`, a `grep` for a known line. Ten seconds,
and it is the only thing that catches a silent failure in the middle of a
pipeline. `set -e` does not help when the failure is `2>/dev/null`.

**None of this is why `.env` is safe.** Rules describe intentions; the control
is `.githooks/pre-commit`, which refuses any commit that stages a `.env`, that
carries a secret key shape, or — the check aimed squarely at the two incidents
above — that is made while `.gitignore` has stopped ignoring `.env`. Read
`.githooks/README.md`. If you are working in a fresh clone, `npm install` wires
it up; `npm run hooks:install` does it on demand.

### Measure platform claims against this project before recording them

Twice a confident, well-sourced, general claim about Supabase turned out not to
describe these projects:

- *"The fail-closed default landed for new projects on 30 May 2026, and both
  projects were created on 28 August, therefore both are fail-closed."*
  Dev was fail-open on all three settings, with `anon=arwdDxtm` — insert,
  update and delete — on every new table.
- *"`create event trigger` requires superuser, and the migration role is not
  one, therefore automatic RLS cannot be versioned."*
  The migration role created and dropped one on both projects, and
  production's `ensure_rls` is owned by `postgres`.

Both claims were true of something. Neither was true here. A release note tells
you what a default **was**; documentation tells you what the platform
**usually** does. Neither is evidence about the project in front of you.

So: **a platform claim gets measured against this project before it is written
down as a fact about it** — and where the measurement is cheap, the probe goes
in `supabase/tests/` so the next person measures instead of inheriting my
conclusion. `can_a_migration_install_automatic_rls` exists because the second
claim above was wrong; it now answers the question per project, for good.

Where a claim cannot be measured, record it as a claim, with its source and the
date, not as a property of the project.

### Instruments that lie quietly

Measuring only beats remembering when the instrument is honest. Four here were
not. Each is worse than an error, because each returns a plausible answer and
nothing looks wrong:

- **A caching web proxy** served day-stale pages for 36 hours and manufactured
  the appearance of a poller outage that had not happened. Distinct
  cache-busting URLs did not defeat it — it was not keying on the full URL. The
  asymmetry is the defence: a stale cache can only ever return an OLDER
  `built_at`, never a newer one. Demand that it has MOVED, and never read a
  non-move as proof of anything.
- **Cloudflare's edge served a stale editor asset to a `cmp` that was checking
  the deploy.** 2026-10-01: `npm run deploy:editor` uploaded four files;
  fetching them back, two matched local and two were the PREVIOUS version,
  missing every new marker. The deploy was fine. `?t=<epoch>` did not defeat it
  — the asset is keyed by path, so the query string changed nothing — and the
  response said `cf-cache-status: HIT` with `cache-control: max-age=0,
  must-revalidate`, which is a cache claiming freshness it had not checked.
  Re-fetching with `-H 'Cache-Control: no-cache' -H 'Pragma: no-cache'` forced
  revalidation and all four then matched byte for byte.

  So **verify a deploy with revalidation headers, not a cache-busting query**,
  and treat "the served file differs" as a claim about the cache until it
  survives a no-cache fetch. The failure direction is the same as the proxy
  above: a cache can only hand you something OLDER, so a mismatch is ambiguous
  while a match is conclusive.

  **That technique is now a script**: `npm run check:editor` walks
  `editor/public/`, asks the origin for each file with those two headers, and
  compares bytes. It exists because the deploy has no trigger at all --
  measured 2026-12-08, a deploy uploaded THREE files when two had been edited,
  and the third was `tokens.css`, unchanged since 2026-10-24. The editor had
  been serving October's shell width and gutter for six weeks, with nothing
  broken, nothing logged, and the only tell being that wrangler prints the
  names of what it uploads.

  It is ONE-DIRECTIONAL: it walks the local tree and asks for each file, so a
  file deployed and since deleted locally is invisible to it. The assets API
  offers no listing to compare against, and claiming otherwise would be a
  check that reads clean because it stopped looking.

  It is deliberately NOT in `npm run check`. That gate runs before a push, and
  "the editor is not deployed yet, because I am still pushing" is the honest
  state at that moment rather than a fault.
- **A FUSE mount reported every file as mode 600**, whatever its real
  permissions — `README.md` read 600 too. `.env` was reported safe and was
  actually 644. A permission read through a bridge is fabricated by the bridge.
- **`data/snapshot.json` ANSWERS AS IF IT WERE PRODUCTION, whatever its age.**
  On 2026-12-08 a direct read of `public.organizers` was refused, so the
  question "which organizer owns the live event?" was answered from the
  snapshot on disk instead. It parsed, it was well-formed, and it was five
  days old: it said two organizers and one event where production held three
  and two. The answer given from it — *"Nissartango owns no events, the live
  one is Ka & Jeff's"* — was wrong, and it was handed over as the slug to
  put in a `delete`.

  The file carries NO fetch timestamp inside it, so nothing in the content
  betrays the staleness; `build-info.json` does, and it is the one that
  disagreed. **Before using the snapshot as evidence about production, run
  `npm run build` (which re-fetches) or read `counts` out of the deployed
  `build-info.json`** — it carries `fetched_at` precisely so this question has
  an answer. `ls -l` on the file works too and is cheaper.

  Same failure direction as the caches above: what you get back is OLDER than
  the truth, never newer. So a snapshot AGREEING with a fresh count is
  conclusive, and a snapshot on its own is not.
- **`git grep -E` has no `\b`.** It is POSIX ERE. A pattern using one matches
  nothing, and inside an alternation it returns the *other* branch's hits, which
  reads as a clean and complete result. Measured 2026-09-19 on this repo:
  `-E '\bCMS\b'` found **0** in AGENTS.md; `-P '\bCMS\b'` found **4**. Use `-P`,
  or `-F` for a literal.
- **`${PIPESTATUS[0]}` is a bash-ism and yields empty in zsh** — it is
  `$pipestatus[1]`, 1-indexed. Worse, `cmd | tail` makes `$?` report *tail's*
  status, so a failing command reads as `exit=0`. This corrupted three separate
  measurements in one sitting, including both staleness guards being recorded as
  silent when each had correctly exited 1. **Capture exit codes without a pipe.**
- **GREPPING THE DEPLOYED CSS LIES IN TWO SEPARATE WAYS**, and both return an
  empty result that is indistinguishable from "the deploy failed". Both were hit
  on 2026-10-14/15 while confirming rules that were, in fact, live.

  **The minifier rewrites media queries into range syntax.**
  `@media (max-width: 30rem)` ships as `@media (width<=30rem)`. A grep for
  `max-width` against the served CSS found **0** hits for every rule looked
  for — including ones known to exist — which reads exactly like nothing having
  deployed. What the build serves:

      @media (width<=30rem){ … }   @media (width<=40rem){ … }
      @media (width<=48rem){ … }   @media (width<=62rem){ … }

  **Astro inlines small scoped stylesheets into the page HTML.** A component's
  rules are then in a `<style>` block, not in any `/_astro/*.css` the page
  links. Confirming `.flyer` on an event page by fetching the linked stylesheet
  found nothing — and neither were `.details`, `.back`, `.banner`, `.dates`,
  `.prose` or `.cta` there, which is the tell: a whole component's worth of
  rules missing at once is a wrong FILE, not a lost rule. It was 3309 bytes of
  inline CSS in the page itself.

  So **read both, and let the inconsistency be the signal**. The thing that
  actually resolved it was not a better grep: it was noticing that the word
  `flyer` appeared once in the HTML while the page emitted zero `<img>` tags.

      curl -s -H 'Cache-Control: no-cache' <url> > p.html
      # linked:
      for c in $(grep -o '/_astro/[^"]*\.css' p.html | sort -u); do curl -s "<origin>$c"; done
      # inline — do not skip this one:
      python3 -c "import re,sys;print(''.join(re.findall(r'<style>(.*?)</style>',open('p.html').read(),re.S)))"

- **A GREP OVER COLOURED OUTPUT RETURNS NOTHING, which reads as a dead
  script.** `prove-rls.sh` colours its verdicts, so every line really begins
  with an ANSI escape and `grep -c '^ok '` matches zero. Measured 2026-12-10,
  one line after the script itself printed `44 passed, 0 failed`:

      ok 0   rouges 0   sautees 0        <- the grep
      44 passed, 0 failed                <- the script, same run

  A zero here is indistinguishable from "the suite never ran", from "every
  proof was skipped", and from "the stack is down" — which is the whole family
  this list is about, arriving through the terminal's own formatting rather
  than through a cache or a bridge.

  **The two scripts differ, which is why the habit transfers wrongly.**
  Measured both ways on the same two logs, 2026-12-10:

                          raw   stripped
      test-schema.sh      159    159      <- does not colour
      prove-rls.sh          0     44      <- colours

  So the recount command documented further down for `test-schema.sh` is
  honest as written, and the same command is worthless against `prove-rls.sh`.
  Asserted in both directions on purpose: if either script changes its mind
  about colour, this table is what says so.

  Strip first, then count:

      sed $'s/\033\[[0-9;]*m//g' rls.log | grep -c '^ok '

  Better still, read the script's own summary line when it has one: it counted
  before anything coloured it.

- **`RETURNING` INSIDE A ROLLED-BACK TRANSACTION REPORTS THE WORK IT DID AND
  LEAVES NOTHING.** Measured 2026-12-11, deleting the Bicilonga organizer: the
  statement printed

      supprimes | noms
              1 | {Bicilonga}

  and the row was still there afterwards. `returning` describes what the
  statement did INSIDE the transaction; it cannot know how that transaction
  ends, and a `rollback` emits no second message. So a rehearsal block and a
  real deletion print the identical success — the same shape as the dry run in
  gotcha 9, arriving this time through a `begin` that was suggested as a
  SAFETY measure.

  **The proof of a write is a re-read in a separate statement**, outside the
  transaction that did the work. A `returning` count is a description, not
  evidence.

- **`supabase storage rm` DELETES NOTHING AND REPORTS NO ERROR** in CLI
  2.116.0. Measured 2026-12-11 against production, three times — one file, three
  files at once, and `-r` over the folder — each returning

      {"deleted":[],"buckets_deleted":[],"message":""}

  with all four objects still listed by `supabase storage ls` afterwards. An
  empty `deleted` array and an empty `message` read as "nothing needed doing".
  `supabase storage cp` and `ls` work correctly on the same paths in the same
  version, which is what makes the failure plausible rather than suspicious:
  the path form is proven good by the neighbouring command.

  Not diagnosed further, deliberately — the CLI offers v3.6.0 and this one
  applies migrations to production, so upgrading it is not a side effect to
  take while cleaning up a bucket. The three orphans went from the dashboard
  instead, the same day, and the bucket was then read both ways to confirm it.

  **So the live lesson is narrow: do not trust this command's report, and do
  not reach for it to delete.** `cp` and `ls` are fine. If a later version
  fixes `rm`, measure it against a throwaway object before believing it —
  the failure mode here is a success message, so a working `rm` and a broken
  one are indistinguishable without a second reading.

The shape they share: a confident answer from a layer nobody was thinking about.
When a result is surprising, suspect the instrument before the system.

### Never paste a token or a connection string into a chat

An admin access token was pasted on 2026-09-19. Its session was revoked with
`POST /auth/v1/logout?scope=global` (204), verified by SQL: `auth.sessions` and
`auth.refresh_tokens` both went to zero — by DELETION, not by a `revoked` flag,
which is what GoTrue actually does. A prediction of `refresh_revoked = 1` was
wrong; `refresh_live = 0` was the number that mattered.

**The access token itself could not be revoked.** PostgREST validates signature
and expiry and consults no session table, so an issued JWT is live until its
`exp` regardless of what happens to the session. The only other lever is
rotating the signing key, which invalidates every token at once. Revoking a
session closes refresh, not the hour already granted.

There is no "Sign out user" control in Authentication → Users — the menu offers
Remove MFA factors, Ban user and Delete user. The logout API is the route.

**`supabase projects api-keys` prints legacy `service_role` JWTs in full.** It
masks the newer `sb_secret_…` key (printing a short prefix then dots) and does NOT mask the
legacy JWT-format `anon` and `service_role` keys, which are printed complete.
On 2026-09-23 that put dev's `service_role` JWT into a chat transcript while
fetching dev's *publishable* key, which is public and was the only part wanted.

Two things made it worse than it had to be:

- the output is **one single JSON line**, so `| grep publishable` matched the
  whole thing. A line-oriented filter over line-oriented output is an
  assumption, and this command breaks it.
- the masking is inconsistent between key formats, so seeing one key masked is
  no evidence that the others are.

If you need a publishable key, take it from the dashboard, or pipe through `jq`
selecting exactly that key — never a grep. If this command has already been
run, treat that project's legacy keys as burned and disable them (Settings →
API Keys → Legacy keys).

## Supabase

Schema lives in `supabase/migrations/` and is applied with the CLI, never
through the dashboard or an MCP connector. As of the first `db push` to the
hosted project those files are history: **append new migrations, never edit an
applied one.**

Project settings that live in the dashboard and do NOT travel with this repo
are written down in **`supabase/PROJECT_SETUP.md`** — read it before pushing to
any project. Short version: Data API on, automatically-expose-new-tables off,
automatic RLS on. A mistake should deny, not expose.

That file also says **which project is which**, and the names mislead:
`eqcgeqzzuzcwrflwasjo` ("dimuthu-wije's Project") is production and holds
everything; `hjsekipqryfuwdkhxuks` ("nissartango-dev") is dev. **Read the ref,
never the name.**

Dev is real, not a placeholder. Measured 2026-09-17: the same eight migrations
as production, with an identical column signature on all five base tables. It is
referenced by `.env.example`, `scripts/check-db.sh`, `PROJECT_SETUP.md`, this
file, and the ops files in the backup deliverable. It is empty of *content* by
policy — truncated before each restore rehearsal and again after — which is not
the same as unused.

Dev is also deliberately fail-open on `automatic_rls`: production's `ensure_rls`
event trigger is not installed there on purpose, so a migration that forgets
`enable row level security` fails visibly instead of being silently corrected.
**Do not "fix" that** — it is what makes dev the canary for a defective
migration.

What is still missing is a dev/prod split in **operation**: production remains
the only project holding content, still live, still restored by hand. This
section previously said dev was "empty and referenced nowhere" and that there
was "no dev/prod separation"; both were false when measured on 2026-09-17, and
`PROJECT_SETUP.md` was corrected then while this file was not.

Check the ref before you push.

`editor/public/aide/` is the organizer's guide — the only prose page in the
editor, readable signed OUT, because somebody who cannot sign in is exactly who
needs it. It repeats the form's field labels, its option lists and its error
messages, so **it drifts the moment a label changes and nothing will tell you**.
Every label in it was read out of `event.js` and `organizer.js` rather than
recalled, on 2026-10-03; do the same when you change one. Its flow diagram is
inline SVG using the stylesheet's own variables, so it follows the light/dark
switch and its words stay selectable.

The editor can now be run against dev instead of production:

```
./scripts/seed-dev-editor.sh --help   # once: dev is empty of users too
npm run dev:editor                    # http://localhost:3000 -> dev
```

The ORIGIN picks the project (`editor/public/target.js`), so
`editor.nissartango.fr` is production and everything else is dev — there is no
flag to get wrong, and `tests/editor-config.test.js` asserts no other hostname
can reach production. Port 3000 is dev's `site_url`, not a preference. Until
2026-09-23 the editor hard-coded production, so every time anyone ran it they
were editing the live agenda.

Verification:

```
./scripts/test-schema.sh          # 165 in-database assertions, local only
./scripts/create-test-users.sh    # test accounts (local only, deletes/recreates)
./scripts/prove-rls.sh            # 44 HTTP proofs with the anon key
```

**165 MEASURED on 2026-12-14**, when the per-date tDJ added five: 165 `ok`
lines out of a passing run and 165 static calls, the two readings agreeing.
That run also caught a regression nobody else would have: **the anon surface
is written down TWICE** — here in `schema_tests.sql` and in
`grants_check.sql` check 1 — and `moderation_pulse` had been added to the
second only, because grants_check runs against dev and prod while this file
needs Docker, and Docker was off that morning. The hosted half went green on
the push and said nothing. The cheap check to run is not the one that covers
the local stack.

**AND prove-rls.sh RAN 25 OF ITS 44 BEFORE THE CREDENTIALS WERE SET**, which
is the 2026-12-08 lesson arriving again in a friendlier form: it prints
`(logged-in proofs skipped: …)` and then `25 passed, 0 failed`, and a reader
in a hurry sees only the second line. The nineteen it skips are every proof
that writes as a real editor. Set `EDITOR_EMAIL` / `EDITOR_PASSWORD` from
`create-test-users.sh` and it is 44.

**160 was MEASURED on 2026-12-11**, when `20261211120000` added one: 160 `ok`
lines out of a passing run and 160 static calls. That run also applied every
migration from scratch through `supabase db reset`, which is the cheapest
proof a new migration's SQL is valid at all — worth doing before the commit
rather than after, because a migration in git that has executed nowhere is a
claim.

**159 was MEASURED on 2026-12-10**, when `20261210120000` added three — both
readings again, and they agreed: 159 `ok` lines out of a passing run (`ALL SCHEMA
TESTS PASSED`, `ALL RLS TESTS PASSED`), and 159 static calls. This paragraph
stood for an hour saying 159 was the count WRITTEN and not seen to pass, because
Docker was down when the number changed; that was true when written and is the
right thing to write in that state. It is corrected rather than deleted, because
the shape recurs: a count edited alongside the assertions is a claim, and only a
run settles it.

**156 was MEASURED on 2026-12-08**, two ways that agreed: 156 `ok` lines out of
a passing run, and 156 `check_eq` / `must_fail` / `must_fail_code` calls across
the two suite files. That line said **117** until then — stale by 33, which is
several rounds of assertions added without anybody touching it, and it had been
wrong far longer than the bug that prompted the recount. A number in prose
decays silently; both readings above take ten seconds:

```
./scripts/test-schema.sh 2>&1 | grep -c '^ok '
cat supabase/tests/{schema_tests,rls_tests}.sql | grep -cE 'select (check_eq|must_fail|must_fail_code)\('
```

`supabase/tests/grants_check.sql` is read-only and safe against any project,
including production — it is the half of the suite that the local stack cannot
answer honestly.
