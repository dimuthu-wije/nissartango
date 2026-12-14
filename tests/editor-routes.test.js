/**
 * Run with:  npm test
 *
 * CAN AN ORGANIZER REACH THEIR OWN EVENTS?
 *
 * Until 2026-12-08 the answer was no, and nothing said so. The editor has two
 * routes for one page --
 *
 *     /event/            create
 *     /event/?id=<uuid>  edit
 *
 * -- and every link to the second one was in queue.js, which admin-only.js
 * hides and which the page itself refuses on is_admin(). So the edit form was
 * reachable by the maintainer and by nobody else, while RLS had granted every
 * member both halves of the capability since 20260828190100:
 *
 *     events_member_select  using (is_member(organizer_id))
 *     events_member_update  using / with check (is_member(organizer_id))
 *
 * The permission was there, the door was not, and the one instrument that
 * should have caught it was pointing the other way: editor/public/aide/ had
 * been telling organizers to open their event since October without being able
 * to say from where. A guide describing a control that was never built looks
 * exactly like a guide describing one that works.
 *
 * These are TEXT assertions over committed files, like the footer and Type-row
 * guards in format.test.js. They cannot prove the page renders -- nothing in
 * this repo can, the editor has no DOM test -- but they are enough to catch
 * the two failures that actually happened: a route with no link to it, and a
 * guide naming a control by a label the code does not use.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../editor/public/${p}`, import.meta.url), 'utf8');

const EVENT_JS = read('event.js');
const QUEUE_JS = read('queue.js');
const AIDE = read('aide/index.html');

/** Accent- and case-insensitive, because a label is prose and this is a match. */
const fold = (s) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

test('the edit route has a door outside the admin queue', () => {
  // THE REGRESSION ITSELF. `/event/?id=` built in queue.js and nowhere else is
  // the exact state that shipped for two months.
  const EDIT_LINK = '/event/?id=${encodeURIComponent(';
  assert.ok(QUEUE_JS.includes(EDIT_LINK),
    'queue.js no longer links to the edit form — this test is now measuring the wrong thing');
  assert.ok(EVENT_JS.includes(EDIT_LINK),
    'nothing outside the admin-only queue links to /event/?id=, so an organizer '
    + 'cannot reach their own events without typing a uuid');
});

test('the list is on the create page, and only there', () => {
  // Guarded because the condition is the whole design: in edit mode the event
  // you came for is already on screen, and a copy is a create form with a
  // subject. A list in either case offers a door you have walked through.
  assert.match(EVENT_JS, /if \(!existing && !template\) frag\.appendChild\(yourEventsSection\(\)\);/);
});

test('the list asks the database for the scoping, not itself', () => {
  // allEvents() asks for every event; RLS answers with the caller's. An
  // organizer_id filter added here would be a second, wrong answer to a
  // question the database already answers — and an admin would stop seeing
  // everything.
  assert.ok(EVENT_JS.includes('allEvents(EVENT_LIST_LIMIT)'));
  assert.ok(!/yourEventsSection[\s\S]{0,2000}organizer_id/.test(EVENT_JS),
    'the list filters by organizer_id — that is RLS\'s job and it already does it');
});

test("the organizer's guide names the section the code actually renders", () => {
  // Same drift class as the Type row in format.test.js, and the same cost: the
  // guide sends somebody to a heading, and a rename makes the instruction point
  // at nothing. It cannot be followed and it cannot be seen to be wrong.
  const heading = EVENT_JS.match(/function yourEventsSection\(\) \{\s*const b = box\('idle', '([^']+)'/);
  assert.ok(heading, 'cannot find the heading yourEventsSection renders');
  assert.ok(fold(AIDE).includes(fold(heading[1])),
    `the guide never mentions « ${heading[1] } », which is what the page calls the section`);
});

test('the guide names both links the list offers', () => {
  // Extracted from the code rather than typed here, so renaming a link breaks
  // this test instead of quietly making the guide wrong.
  const labels = [...EVENT_JS.matchAll(/el\('a', '([^']+)', 'linkish'\)/g)].map((m) => m[1]);
  assert.ok(labels.length >= 2, `expected at least two link labels, found ${labels.length}`);
  for (const label of labels) {
    assert.ok(fold(AIDE).includes(fold(label)),
      `the list offers « ${label} » and the guide never says so`);
  }
});

test('every footer calls /event/ what the guide calls it', () => {
  // Three of the four footers said "Nouvel événement", which stopped being
  // true the moment the page grew a list — and the guide tells people to use
  // the Événements menu. A label and an instruction that disagree send
  // somebody looking for a menu item that is not there.
  const pages = ['index.html', 'aide/index.html', 'organizer/index.html', 'queue/index.html'];
  let found = 0;
  for (const p of pages) {
    for (const m of read(p).matchAll(/<a href="\/event\/">([^<]+)<\/a>/g)) {
      found++;
      assert.ok(fold(m[1]).includes('evenements'),
        `${p} labels /event/ as « ${m[1]} »; the guide calls it Événements`);
    }
  }
  assert.equal(found, pages.length, `expected one /event/ link per footer, found ${found}`);
});

test("the guide's \u00ab deux temps \u00bb is the code's gate, not a convention", () => {
  // The guide tells an organizer that an exception cannot be entered while
  // creating -- that it is always a second pass, even when the skipped date is
  // known in advance. That is true only because exceptionsSection() is gated on
  // the event existing, which it has to be: an exception row is keyed by
  // event_id and the database assigns none until the insert.
  //
  // The section was renamed datesSection() on 2026-12-14, when it became a
  // grid of every date rather than a list of exceptions. The gate is the
  // same gate and the guide's sentence is still load-bearing; only the name
  // this test matches on moved.
  //
  // If that gate ever goes, the guide does not become merely out of date. It
  // keeps telling people to save and reopen when they no longer need to, which
  // is advice they can follow forever without discovering it is wrong.
  assert.match(EVENT_JS,
    /if \(existing\) frag\.appendChild\(datesSection\(/,
    'the dates section is no longer gated on the event existing — '
    + 'the guide still says it is always two passes');
  assert.ok(fold(AIDE).includes('en deux temps'),
    'the guide no longer warns that an exception is a second pass');
});

test('every editor page that links /event/ is a page that exists', () => {
  // Cheap, and it is the half a text assertion can honestly cover: the routes
  // named above are directories on disk, so a rename shows up here rather than
  // as a 404 an organizer meets.
  const dirs = readdirSync(new URL('../editor/public/', import.meta.url), { withFileTypes: true })
    .filter((d) => d.isDirectory()).map((d) => d.name);
  for (const d of ['event', 'queue', 'organizer', 'aide']) {
    assert.ok(dirs.includes(d), `editor/public/${d}/ is gone but is still linked`);
  }
});
