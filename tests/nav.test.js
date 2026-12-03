/**
 * The navigation array, and the rule that keeps it honest.
 *
 * WHY THIS FILE EXISTS. On 2026-12-03 the live site served a menu item
 * pointing at `/#evenements` while the home page carried no such id: that
 * section is emitted under `later.length > 0`, and with one event in the
 * database there was nothing to put in it. The item scrolled to the top and
 * nothing anywhere said so. It had been that way since the entry was added.
 *
 * Three things conspired, and the tests below are aimed at each:
 *
 *   - verify-build check 8 strips `#...` before resolving, deliberately, so
 *     the link was checked as `/` and passed. check 8c now resolves the
 *     fragment itself, which catches it in a BUILD.
 *   - the fixture has nineteen events and therefore always has the section,
 *     so designing against it could never surface this.
 *   - nothing asserted the array's own shape, which is what this file adds:
 *     a fragment entry that forgets `needsSection` is now a failing test
 *     rather than a dead link on a quiet agenda.
 *
 * IMPORTING A .ts FROM A .js TEST works because node strips types; measured
 * on the pinned 22.23.2, which tests/node-version.test.js binds to
 * .node-version and .nvmrc. It fails LOUDLY on a node without that --
 * `ERR_UNKNOWN_FILE_EXTENSION ... ".ts"`, measured on 20.19.5 -- rather than
 * skipping quietly, which is the failure mode that would matter. Note that
 * package.json engines still admits older 22.x releases; where in the 22 line
 * unflagged stripping begins was NOT measured here, so no number was written
 * into engines on the strength of a guess.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { NAV, navFor, isCurrent } from '../src/data/nav.ts';

const labels = (items) => items.map((i) => i.label);

test('an entry whose section is present is kept', () => {
  assert.deepEqual(labels(navFor(['evenements'])), ['Agenda', 'Évènements', 'Archives']);
});

test('an entry whose section is absent is dropped, and only it', () => {
  assert.deepEqual(labels(navFor([])), ['Agenda', 'Archives']);
});

test('order is the array\'s order, not the order sections were given', () => {
  // The page is read top to bottom and the menu mirrors it, so a caller
  // passing sections in some other order must not reshuffle the menu.
  assert.deepEqual(labels(navFor(['evenements'])), labels(NAV));
});

test('a section nobody asked for changes nothing', () => {
  assert.deepEqual(labels(navFor(['evenements', 'contacts', 'blog'])),
    ['Agenda', 'Évènements', 'Archives']);
});

test('any iterable of names works, not just an array', () => {
  // The layout passes an array today; a Set is the obvious thing for a caller
  // collecting sections as it renders them.
  assert.deepEqual(labels(navFor(new Set(['evenements']))), labels(NAV));
  assert.deepEqual(labels(navFor(new Set())), ['Agenda', 'Archives']);
});

test('navFor does not mutate NAV', () => {
  // It returns a filtered copy. A later `splice` would pass every assertion
  // above on the first call and empty the menu on the second.
  const before = [...NAV];
  navFor([]);
  navFor([]);
  assert.deepEqual(NAV, before);
  assert.equal(NAV.length, 3);
});

test('every fragment entry declares the section it needs', () => {
  // THE ASSERTION THAT WOULD HAVE CAUGHT THE ORIGINAL BUG. Adding
  // `/#contacts` to the array without wiring it up is a dead link on any
  // build that does not emit that id, and the build only catches it once
  // some build actually lacks the section -- which, on the fixture, never
  // happens.
  for (const item of NAV) {
    const hash = item.href.indexOf('#');
    if (hash < 0) continue;
    assert.ok(item.needsSection,
      `${item.href} is a fragment link and declares no needsSection`);
  }
});

test('needsSection names the fragment in its own href, so the two cannot drift', () => {
  for (const item of NAV) {
    if (!item.needsSection) continue;
    assert.equal(item.href.slice(item.href.indexOf('#') + 1), item.needsSection,
      `${item.label}: href fragment and needsSection disagree`);
  }
});

test('a non-fragment entry never carries needsSection', () => {
  // A page either exists in dist/ or fails check 8; hiding its menu item on a
  // content condition would mean a page reachable from nowhere, which is the
  // failure /archives/ was built to end (Outstanding 4).
  for (const item of NAV) {
    if (item.href.includes('#')) continue;
    assert.equal(item.needsSection, undefined,
      `${item.label} is a page, not a section, and must always be listed`);
  }
});

test('isCurrent matches a page exactly and never a section', () => {
  assert.ok(isCurrent('/', '/'));
  assert.ok(isCurrent('/archives/', '/archives/'));
  assert.ok(!isCurrent('/archives/', '/'));
  // A fragment entry is not a page and must never be marked current, on the
  // agenda least of all -- where its target actually lives.
  assert.ok(!isCurrent('/#evenements', '/'));
  // An event page belongs to whichever listing still carries it, which the
  // layout cannot know, so no entry is current there.
  assert.ok(NAV.every((i) => !isCurrent(i.href, '/evenements/2026-10-27-milonga-la-loca/')));
});
