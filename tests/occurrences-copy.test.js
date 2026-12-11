/**
 * Run with:  npm test
 *
 * editor/public/occurrences.js is a verbatim copy of src/lib/occurrences.js,
 * because the editor is a separate static deployment with no build step and
 * cannot import across the repo. A copy is a liability: the original changes,
 * the copy does not, and the two quietly disagree.
 *
 * This is the thing that makes the copy tolerable, and it is the same bargain
 * tests/zone-copy.test.js strikes. It imports BOTH and asserts they agree on
 * the cases where getting expansion wrong is visible: a monthly series that
 * skips a short month, a recurrence_end read as a date in the event's own
 * zone, and a series crossing a DST changeover.
 *
 * WHAT THE EDITOR USES IT FOR. One function, expand(), to offer the dates a
 * series actually has instead of a bare calendar. The rest of the module is
 * the agenda's and is dead there; see the header on the copy for why it is
 * kept rather than trimmed.
 *
 * If this fails, do not fix it by editing editor/public/occurrences.js by
 * hand. Copy src/lib/occurrences.js over it again and put the header back.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import * as original from '../src/lib/occurrences.js';
import * as copy from '../editor/public/occurrences.js';

const PARIS = 'Europe/Paris';
const NOW = new Date('2027-01-10T12:00:00Z');

/** Dates only: what both sides must agree on, and what the editor renders. */
const keys = (mod, event) =>
  mod.expand(event, [], { now: NOW }).map((o) => o.dateKey);

test('the copy exports exactly what the original does', () => {
  assert.deepEqual(Object.keys(copy).sort(), Object.keys(original).sort());
});

test('both expand the same series to the same dates', () => {
  const cases = [
    // A weekly series across the spring changeover. 20:00 local must stay
    // 20:00 local, which is the whole reason zone.js exists.
    { label: 'weekly across spring forward',
      event: { id: 'a', starts_at: '2027-03-16T19:00:00Z', timezone: PARIS,
               recurrence: 'weekly', recurrence_end: '2027-04-20',
               extra_dates: [] } },
    // A monthly series started on the 31st: February has no 31st and the
    // expansion must SKIP rather than roll into March.
    { label: 'monthly from the 31st',
      event: { id: 'b', starts_at: '2027-01-31T20:00:00Z', timezone: PARIS,
               recurrence: 'monthly', recurrence_end: '2027-06-30',
               extra_dates: [] } },
    // recurrence_end is a DATE in the event's zone, and the whole of that day
    // counts -- an occurrence at 20:00 on the end date is included.
    { label: 'biweekly ending on an occurrence day',
      event: { id: 'c', starts_at: '2027-02-02T19:00:00Z', timezone: PARIS,
               recurrence: 'biweekly', recurrence_end: '2027-03-02',
               extra_dates: [] } },
    // Not a series at all: starts_at plus the explicit extra days, which is
    // how a multi-day workshop is one event.
    { label: 'one-off with extra dates',
      event: { id: 'd', starts_at: '2027-05-14T16:00:00Z', timezone: PARIS,
               recurrence: 'none', recurrence_end: null,
               extra_dates: ['2027-05-15', '2027-05-16'] } },
  ];
  for (const { label, event } of cases) {
    const a = keys(original, event);
    const b = keys(copy, event);
    assert.ok(a.length > 0, `${label}: the original produced no dates, so this proves nothing`);
    assert.deepEqual(b, a, `disagreed on ${label}`);
  }
});

test('both agree that a moved occurrence reports its NEW date', () => {
  // The editor must therefore expand with NO exceptions when it is building a
  // list of occurrence_date values, because occurrence_date is the date the
  // series WOULD have used. Asserted here so that the day this behaviour
  // changes, the editor's reason for passing [] is re-read rather than
  // silently invalidated.
  const event = { id: 'e', starts_at: '2027-02-02T19:00:00Z', timezone: PARIS,
                  recurrence: 'weekly', recurrence_end: '2027-02-17',
                  extra_dates: [] };
  const exceptions = [{ occurrence_date: '2027-02-09', kind: 'moved',
                        moved_starts_at: '2027-02-11T19:00:00Z', note: null }];
  for (const mod of [original, copy]) {
    const got = mod.expand(event, exceptions, { now: NOW }).map((o) => o.dateKey);
    assert.ok(got.includes('2027-02-11'), 'the moved date is missing');
    assert.ok(!got.includes('2027-02-09'), 'the original date is still reported');
  }
});
