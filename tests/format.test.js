/**
 * Run with:  npm test
 *
 * Two jobs, like zone-copy.test.js: prove the behaviour, and keep
 * editor/public/format.js honest as a verbatim copy of src/lib/format.js. The
 * editor is a separate static deployment with no build step and cannot import
 * across the repo, so the copy exists; a copy nothing checks is a liability.
 *
 * If the copy test fails, do not hand-edit editor/public/format.js. Copy
 * src/lib/format.js over it again, header comment included.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import * as original from '../src/lib/format.js';
import * as copy from '../editor/public/format.js';

const { FORMAT_LABELS, FORMATS, formatsOf, formatSummary, formatProse } = original;

test('a single-format event reads as it always did', () => {
  assert.equal(formatSummary({ formats: ['milonga'] }), 'Milonga');
  assert.equal(formatSummary({ formats: ['marathon'] }), 'Marathon');
});

test('a class followed by dancing is two formats, in reading order', () => {
  // The point of the whole column. Ticking the boxes in either order must
  // produce the chronological reading, never "Soirée · Cours".
  assert.equal(formatSummary({ formats: ['cours', 'soiree'] }), 'Cours · Soirée');
  assert.equal(formatSummary({ formats: ['soiree', 'cours'] }), 'Cours · Soirée');
  assert.equal(formatSummary({ formats: ['milonga', 'practica'] }), 'Practica · Milonga');
});

test('duplicates collapse', () => {
  // A CHECK may not contain the subquery distinctness needs (0A000), so the
  // database has only a length bound and the duplicate has to die somewhere.
  // This is where.
  //
  // THIS COMMENT USED TO SAY "the CHECK cannot refuse ['cours','cours']", and
  // since 2026-12-10 that is no longer true of that one pair:
  // events_cours_not_alone checks
  // `cardinality(array_remove(formats,'cours')) > 0`, which {cours,cours}
  // fails. That was a deliberate side effect -- see 20261210120000 -- and it
  // is not distinctness: {milonga,milonga} is still legal, which is why the
  // assertion below is the one that proves this function is still needed.
  assert.deepEqual(formatsOf({ formats: ['milonga', 'milonga'] }), ['milonga']);
  assert.equal(formatSummary({ formats: ['milonga', 'milonga'] }), 'Milonga');
  // Kept as well: a row written before that constraint existed still reaches
  // this function, and a DISPLAY function refusing to render what it is handed
  // is the wrong failure.
  assert.deepEqual(formatsOf({ formats: ['cours', 'cours'] }), ['cours']);
  assert.equal(formatSummary({ formats: ['cours', 'cours'] }), 'Cours');
});

test('`type` is gone and is no longer consulted', () => {
  // It was a one-day fallback: 20261001120000 left `formats` nullable while the
  // deployed editor still wrote only `type`, and 20261001140000 dropped the
  // column once the editor had caught up. A row carrying only `type` can no
  // longer exist -- `formats` is NOT NULL -- and if one somehow arrives, the
  // honest answer is nothing rather than a guess from a column this schema does
  // not have.
  assert.equal(formatSummary({ type: 'practica' }), '');
  assert.equal(formatSummary({ type: 'milonga', formats: ['cours', 'soiree'] }),
    'Cours · Soirée');
  assert.equal(formatSummary({ formats: null }), '');
  assert.equal(formatSummary({ formats: [] }), '');
});

test('an unknown slug renders as itself rather than vanishing', () => {
  // Same contract the templates had with `TYPE_LABELS[e.type] ?? e.type`: a
  // value the database accepted and this file has not heard of must still
  // reach the page. Silently dropping it would show a milonga as having no
  // format at all.
  assert.equal(formatSummary({ formats: ['bal'] }), 'bal');
  assert.equal(formatSummary({ formats: ['cours', 'bal'] }), 'Cours · bal');
});

test('nothing at all is empty, not "undefined"', () => {
  assert.equal(formatSummary({}), '');
  assert.equal(formatSummary(null), '');
  assert.deepEqual(formatsOf({}), []);
});

test('soiree exists, and every label is non-empty', () => {
  // soiree is the reason that migration happened: every other value is tango
  // vocabulary, and the agenda was then tango-first and not tango-only.
  //
  // It is TANGO ONLY since 2026-12-08, so the value has outlived its
  // original reason. This test does not change: what it asserts is that the
  // label exists and is non-empty, and `soiree` is still a legal value in
  // the CHECK. The day it stops being one, the assertion below it -- FORMATS
  // against the migrations -- is what will say so.
  assert.equal(FORMAT_LABELS.soiree, 'Soirée');
  for (const [slug, label] of Object.entries(FORMAT_LABELS)) {
    assert.ok(label && label.trim(), `${slug} has no label`);
  }
});

test('FORMATS matches the database CHECK, exactly', () => {
  // The list 20261203120000 leaves in place: marathon and encuentro from
  // 20261012120000, which also removed demo, plus spectacle and concert. If
  // the two ever disagree the editor offers a checkbox the database refuses,
  // and the refusal surfaces as a 400 with no explanation on screen.
  //
  // ORDER IS ASSERTED, not just membership, and the test below says why: this
  // is the sequence a badge list reads in, so moving a value is a visible
  // change to every page carrying it and not a tidy-up.
  assert.deepEqual(FORMATS.map((f) => f.value),
    ['cours', 'practica', 'spectacle', 'concert', 'milonga', 'stage',
     'festival', 'marathon', 'encuentro', 'soiree']);
});

test('a performance before the dancing reads in that order', () => {
  // Added 2026-12-03 with spectacle and concert. The pair is the reason they
  // sit before `milonga` in the table rather than at the end: a theatre at
  // 20:00 and a milonga after is the evening in the order it happens.
  //
  // `Milonga · Spectacle` must therefore be unreachable, whichever order the
  // boxes were ticked in -- it would read as a demonstration DURING a milonga,
  // which 20261012120000 removed from this list on purpose and which is still
  // not a format. The assertion is that ticking them the wrong way round
  // cannot produce it.
  assert.equal(formatSummary({ formats: ['spectacle'] }), 'Spectacle');
  assert.equal(formatSummary({ formats: ['concert'] }), 'Concert');
  assert.equal(formatSummary({ formats: ['spectacle', 'milonga'] }), 'Spectacle · Milonga');
  assert.equal(formatSummary({ formats: ['milonga', 'spectacle'] }), 'Spectacle · Milonga');
  assert.equal(formatSummary({ formats: ['milonga', 'concert'] }), 'Concert · Milonga');
  // And the sentence form, which is what the meta description carries.
  assert.equal(formatProse({ formats: ['concert', 'milonga'] }), 'Concert et milonga');
});

test('the footer names every format, and keeps naming them', () => {
  // The footer claims what the agenda covers. On 2026-12-03 it listed SEVEN of
  // the eight formats, and the missing one was `soirée` -- the only value that
  // exists for an evening which is not tango, absent from a sentence promising
  // "les danses sociales" -- a phrase the footer carried until 2026-12-08,
  // when it was removed. Nobody noticed the gap because nothing was looking.
  // This test is what looks now, and it asserts the FORMATS are named, not
  // how the sentence around them is worded.
  //
  // SUBSTRING, LOWERCASED, so the prose stays prose: the footer pluralises
  // ("practicas", "soirées") and capitalises the first word, and none of that
  // should be a test failure. What is asserted is only that each format is
  // NAMED. Rewording the sentence is free; dropping a format is not.
  const layout = readFileSync(new URL('../src/layouts/Layout.astro', import.meta.url), 'utf8');
  const what = layout.match(/<p class="what">([\s\S]*?)<\/p>/);
  assert.ok(what, 'the footer has no <p class="what"> -- this test needs rewriting, not deleting');
  const prose = what[1].toLocaleLowerCase('fr');
  for (const label of Object.values(FORMAT_LABELS)) {
    assert.ok(prose.includes(label.toLocaleLowerCase('fr')),
      `the footer does not name "${label}" -- it claims to say what the agenda `
      + 'covers, so a format missing from it is a claim that has gone stale');
  }
});

test("the organizer's guide offers the same checkboxes the editor does", () => {
  // AGENTS.md on editor/public/aide/: "it drifts the moment a label changes
  // and nothing will tell you". For the one list that is a list of FORMATS,
  // something tells you now -- a guide that names eight boxes beside a form
  // showing ten is worse than no guide, because the reader trusts it and
  // concludes the two they cannot find are not allowed.
  //
  // Only the enumerated row is asserted. The lede above it names a handful as
  // examples and is deliberately not exhaustive; THIS is the authority, and
  // the test is on the authority rather than on every sentence mentioning a
  // format, which would make the guide unwritable.
  const aide = readFileSync(
    new URL('../editor/public/aide/index.html', import.meta.url), 'utf8');
  const row = aide.match(/Cases à cocher\s*:([^<]*)/);
  assert.ok(row, "the guide's Type row no longer reads \"Cases à cocher :\" -- "
    + 'rewrite this test against the new wording, do not delete it');
  const listed = row[1].toLocaleLowerCase('fr');
  for (const label of Object.values(FORMAT_LABELS)) {
    assert.ok(listed.includes(label.toLocaleLowerCase('fr')),
      `the guide's Type row does not list "${label}", which the form offers`);
  }
});

test('the copy exports exactly what the original does', () => {
  assert.deepEqual(Object.keys(copy).sort(), Object.keys(original).sort());
});

test('the copy agrees on every case above', () => {
  const cases = [
    { formats: ['cours', 'soiree'] }, { formats: ['soiree', 'cours'] },
    { formats: ['cours', 'cours'] }, { type: 'practica' },
    { formats: ['milonga', 'spectacle'] }, { formats: ['concert'] },
    { formats: ['bal'] }, {},
  ];
  for (const e of cases) {
    assert.equal(copy.formatSummary(e), original.formatSummary(e),
      `disagreed on ${JSON.stringify(e)}`);
  }
  assert.deepEqual(copy.FORMAT_LABELS, original.FORMAT_LABELS);
});

test('the prose form is a sentence fragment, not a badge', () => {
  // Goes into the meta description and the structured data, where a middot is
  // punctuation to a search engine and noise to a screen reader.
  assert.equal(formatProse({ formats: ['cours', 'soiree'] }), 'Cours et soirée');
  assert.equal(formatProse({ formats: ['practica', 'milonga'] }), 'Practica et milonga');
  assert.equal(formatProse({ formats: ['milonga'] }), 'Milonga');
  // Only the first word capitalised: the rest are common nouns and French does
  // not title-case them. The agenda's dates learned the same thing.
  assert.equal(formatProse({ formats: ['cours', 'soiree'] }), 'Cours et soirée');
  assert.equal(formatProse({}), '');
});

// ---------------------------------------------------------------------------
// The lists that must agree, read from the migrations themselves.
//
// WHY THIS EXISTS. 20261001120000 added `formats text[]` with a CHECK listing
// seven values and kept the single-valued `type`, so the editor writes
// `formats[0]` into an ENUM column. Six of the seven were enum labels.
// `soiree` -- the one the migration existed for -- was not, and the first real
// use of the feature failed with
//
//     invalid input value for enum event_type: "soiree"
//
// The copies that were checked were the ones somebody thought of as copies.
// The enum was not one of them, because `type` is scheduled for deletion --
// and a column scheduled for deletion is still a column that gets written to.
// ---------------------------------------------------------------------------
import { readdirSync } from 'node:fs';   // readFileSync is imported at the top

/** Every migration, with SQL line comments stripped so prose cannot match. */
const migrations = (() => {
  const dir = new URL('../supabase/migrations/', import.meta.url);
  return readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
    .map((f) => readFileSync(new URL(f, dir), 'utf8'))
    .join('\n')
    .replace(/--[^\n]*/g, '');
})();

const quoted = (s) => [...s.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);

test('event_type is dropped, and stays dropped', () => {
  // This test used to assert that the enum's labels matched FORMAT_LABELS,
  // because the editor wrote formats[0] into an enum column and a format that
  // was not a label was a save that failed -- which is exactly how `soiree`
  // broke. 20261001140000 removed the column and the type, so that divergence
  // is no longer possible rather than merely watched.
  //
  // What is worth asserting now is that it did not come back: a new enum column
  // for the same question would reintroduce two authorities for one fact, and
  // the CHECK below would stop being the only one.
  const drop = migrations.lastIndexOf('drop type public.event_type');
  assert.ok(drop > 0, 'event_type is not dropped anywhere in the migrations');

  const lastUse = Math.max(
    migrations.lastIndexOf('alter type public.event_type add value'),
    migrations.lastIndexOf('public.event_type not null'),
  );
  assert.ok(drop > lastUse,
    'something uses public.event_type AFTER it is dropped -- either the drop '
    + 'moved or a column was added back');
});

test('events_formats_known holds exactly the same list', () => {
  // The LAST definition, not the first. This was `.match()` until 2026-10-12,
  // which takes the EARLIEST occurrence in the concatenated migrations. Fine
  // while the CHECK was written once; wrong the moment it was redefined, as
  // the test would then compare FORMAT_LABELS against the SUPERSEDED list and
  // fail against correct code. A migration history has one current answer and
  // several previous ones, and this asserts about the current one.
  const defs = [...migrations.matchAll(/events_formats_known[\s\S]*?array\[([^\]]*)\]/g)];
  const check = defs[defs.length - 1];
  assert.ok(check, 'could not find events_formats_known in the migrations');
  assert.deepEqual(quoted(check[1]).sort(), Object.keys(FORMAT_LABELS).sort(),
    'the CHECK and FORMAT_LABELS disagree: the editor would offer a checkbox '
    + 'the database refuses, and the refusal reaches the person as a 400.');
});
