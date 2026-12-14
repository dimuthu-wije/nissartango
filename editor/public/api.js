// PostgREST, with the caller's own JWT.
//
// Every request carries two things: the publishable key, which identifies the
// project, and the access token, which identifies the PERSON. The first grants
// nothing. The second is what RLS evaluates, in the database, on every row of
// every request -- so what comes back is not filtered by this file and could
// not be widened by editing it. That is the property the whole schema was
// built around, and it is why an editor can be a static page with no server of
// its own.
//
// Note HOW `authenticated` may write `events`: INSERT and UPDATE are granted
// on 21 COLUMNS, not on the table. `status`, `review_note`, `needs_review`,
// `slug` and `created_by` are outside that list, so a status change cannot be
// expressed as a table write at all and has to go through
// approve_event/reject_event, which check is_admin() themselves. The UI cannot
// bypass moderation because there is no request it could send that would.
//
// (An earlier version of this comment said there was no UPDATE grant. That was
// a query against information_schema.role_table_grants, which shows only
// table-level grants and returns nothing for column ones.)

import { SUPABASE_URL, SUPABASE_ANON_KEY } from '/config.js';
import { getSession, refreshSession, claimsOf, AuthExpired } from '/auth.js';

// Re-exported so callers have one import for "the session is gone".
export { AuthExpired };

const REST = `${SUPABASE_URL}/rest/v1`;

function headers(session, extra = {}) {
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${session.access_token}`,
    ...extra,
  };
}

async function handle(res) {
  let body = null;
  try { body = await res.json(); } catch { /* 204 */ }
  if (!res.ok) {
    // 403 and the rest land here. 401 never does -- send() deals with it --
    // and that separation is the point: the session expiring and RLS refusing
    // are different problems with different fixes, and sending someone to the
    // sign-in page for a permission error teaches them nothing.
    // The SQLSTATE is carried on the Error. Without it a caller that needs to
    // tell one refusal from another has to match on the message text, which is
    // prose written in a migration and changes when somebody improves it.
    const err = new Error(body?.message || body?.hint || body?.details || `HTTP ${res.status}`);
    if (body?.code) err.code = body.code;
    throw err;
  }
  return body;
}

/**
 * Send a request with a valid session, and retry once if the server disagrees.
 *
 * getSession() refreshes proactively when the clock says the token is nearly
 * out, which handles the ordinary case. A 401 AFTER that means the token was
 * rejected for a reason the clock could not predict -- revoked elsewhere,
 * signing key rotated, a clock skew wider than the sixty-second margin. One
 * refresh and one retry covers all of those.
 *
 * Exactly one retry, deliberately. If a freshly refreshed token is also
 * refused, retrying again would loop against a server that has made its
 * position clear.
 *
 * `build` is a function rather than a prepared Request because the retry needs
 * to rebuild the headers with the NEW token -- reusing the first attempt's
 * would resend the one that was just rejected, which is the quiet way this
 * pattern fails.
 */
async function send(build) {
  let res = await build(await getSession());
  if (res.status === 401) {
    res = await build(await refreshSession());   // throws AuthExpired if it cannot
    if (res.status === 401) {
      throw new AuthExpired('le serveur a refusé un jeton pourtant fraîchement rafraîchi');
    }
  }
  return handle(res);
}

export const select = (path) =>
  send((s) => fetch(`${REST}/${path}`, { headers: headers(s) }));

export const rpc = (fn, args) =>
  send((s) => fetch(`${REST}/rpc/${fn}`, {
    method: 'POST',
    headers: headers(s, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(args ?? {}),
  }));

/** Does the database think this caller is an admin? Asked, never assumed. */
export const isAdmin = () => rpc('is_admin');

/**
 * The queue: anything awaiting a decision, or flagged for a second look.
 *
 * Deliberately NOT filtered to status=pending alone. `needs_review` is a
 * separate axis -- an already-approved event can be flagged -- and a queue that
 * only showed pending rows would hide exactly the items someone asked to be
 * looked at again.
 *
 * The organizer name is embedded rather than joined here, so a row that RLS
 * hides arrives as null and renders as "(not visible)" rather than throwing.
 */
export const reviewQueue = () =>
  select(
    'events?select=id,slug,title,formats,starts_at,city,location_name,status,' +
    'needs_review,review_note,created_at,organizers(name,slug)' +
    '&or=(status.eq.pending,needs_review.is.true)' +
    '&order=created_at.asc',
  );

/** Recently decided, so a mistake is visible and reversible rather than gone. */
export const recentlyDecided = () =>
  select(
    'events?select=id,slug,title,status,review_note,updated_at' +
    '&status=in.(approved,rejected)&order=updated_at.desc&limit=5',
  );

/**
 * EVERY event this caller can see, newest first.
 *
 * Without it an approved event had no route in the editor at all. The queue
 * lists only `status = pending OR needs_review`, and recentlyDecided() is
 * capped at five -- so approving something removed the only link to its edit
 * form, and anything older than the last five decisions was unreachable
 * without knowing its uuid. That mattered more once the flyer upload became
 * edit-mode-only: approve an event, then be unable to give it a flyer.
 *
 * Capped, because this is every event forever and the site expects ~200 a
 * year. When the cap starts hiding things the answer is a search box, not a
 * bigger number.
 *
 * TWO CALLERS SINCE 2026-12-08, and they are not the same page: the admin
 * queue, and `/event/` -- where it is the only thing that gives an organizer
 * a route to their own events at all. RLS scopes the answer per caller, so
 * neither one filters by organizer and neither one can get that wrong.
 *
 * `recurrence` is selected for the second of them too, added 2026-12-11. A
 * series' `starts_at` is the date it FIRST ran, which for a weekly milonga in
 * its fourth month is a date months behind and tells an organizer nothing
 * about the row they are looking at. The list prints the word instead; see
 * the note where it is rendered.
 *
 * `timezone` is selected for the second of them. An event carries its own
 * zone, and a list that prints every row in Europe/Paris is an hour out on a
 * stage in Buenos Aires. The queue asks for the same rows and ignores the
 * column; see the note on `listWhen()` in event.js for why it is left that
 * way there.
 */
export const allEvents = (limit = 100) =>
  select(
    'events?select=id,slug,title,formats,starts_at,timezone,recurrence,city,status,needs_review' +
    `&order=starts_at.desc&limit=${Number(limit)}`,
  );

export const approve = (id, note) => rpc('approve_event', { p_event: id, p_note: note || null });

/**
 * reject_event takes no default for its note, and the function itself refuses
 * a blank one. Checking here too is not redundant: it is the difference
 * between a disabled button and a round trip that fails.
 */
export const reject = (id, note) => {
  if (!note || !note.trim()) throw new Error('un rejet exige un motif');
  return rpc('reject_event', { p_event: id, p_note: note.trim() });
};

export const markReviewed = (id) => rpc('mark_reviewed', { p_event: id });

// ---------------------------------------------------------------------------
// Events: read one, create, update.
//
// WRITABLE is the 21 columns `authenticated` holds column-level INSERT and
// UPDATE on, measured against production rather than copied from the migration.
// Sending anything outside it is refused by the database, not by this list --
// the list exists so the refusal never has to happen.
//
// Conspicuously absent, and not oversights: `status` (approve_event /
// reject_event only), `review_note` (the admin's channel), `needs_review` (set
// by trigger), `slug` (derived once, permalinks are forever), `created_by`
// (filled from auth.uid() by DEFAULT) and `legacy_slugs`.
// ---------------------------------------------------------------------------

export const WRITABLE = [
  'organizer_id', 'title', 'starts_at', 'duration_minutes', 'timezone',
  'recurrence', 'recurrence_end',
  'location_name', 'location_address', 'location_postal_code', 'city',
  'teachers', 'tdjs', 'price_full', 'price_member', 'price_note',
  'signup_url', 'image_path', 'body',
  'cancelled_at', 'cancellation_note', 'payment_methods', 'formats', 'extra_dates',
];

async function write(method, path, body, prefer = '') {
  return send((s) => fetch(`${REST}/${path}`, {
    method,
    headers: headers(s, {
      'Content-Type': 'application/json',
      // Ask for the row back. Without it a successful write returns 204 and
      // the page has to guess what the database actually stored -- which
      // matters here, because triggers derive the slug and defaults fill in
      // columns the form never sent.
      Prefer: `return=representation${prefer ? `,${prefer}` : ''}`,
    }),
    body: JSON.stringify(body),
  }));
}

/**
 * The organizers this caller may create events FOR.
 *
 * Read from organizer_members, not from organizers. An admin can SELECT every
 * organizer but may only INSERT for ones they are a member of -- so listing
 * `organizers` would offer choices that fail on save with a 403 the person
 * cannot act on.
 *
 * FILTERED BY user_id, AND THAT IS NOT REDUNDANT WITH RLS. members_select is
 *
 *     using (user_id = auth.uid() or is_member(organizer_id) or is_admin())
 *
 * -- the middle clause lets a member read EVERY membership row of an organizer
 * they belong to. So this returned one row per MEMBER, not per organizer. It
 * said "correct by construction", and it was, for as long as every organizer
 * had exactly one member. Adding a second one on 2026-10-03 made the select
 * offer "Nissartango" twice, each row carrying somebody else's `role`.
 *
 * The lesson is narrower than "RLS is not enough": RLS scoped exactly what it
 * promised -- rows this caller may READ -- and that was never the same question
 * as "rows about this caller".
 */
// Les champs de CONTACT sont ramenés en plus de l'identité, pour que le
// formulaire d'événement puisse dire « votre fiche est vide » sans une seconde
// requête. `authenticated` a SELECT sur toutes les colonnes d'organizers, donc
// cela n'élargit aucun droit -- seulement ce qu'on prend la peine de demander.
export const myOrganizers = async () => {
  const { sub } = claimsOf((await getSession()).access_token);
  return select('organizer_members?select=role,organizers'
    + '(id,name,slug,website,instagram,facebook,tiktok,contact_email)'
    + `&user_id=eq.${encodeURIComponent(sub)}`);
};

export const getEvent = (id) =>
  select(`events?select=id,slug,status,needs_review,review_note,${WRITABLE.join(',')}` +
         `&id=eq.${encodeURIComponent(id)}`).then((rows) => rows?.[0] ?? null);

export const createEvent = (fields) =>
  write('POST', 'events', fields).then((rows) => rows?.[0] ?? null);

export const updateEvent = (id, fields) =>
  write('PATCH', `events?id=eq.${encodeURIComponent(id)}`, fields)
    .then((rows) => rows?.[0] ?? null);

// ---------------------------------------------------------------------------
// Exceptions: one DATE of a repeating event, off or moved.
//
// A different thing from events.cancelled_at, and the two are worth keeping
// straight because the form used to offer only the wrong one:
//
//   events.cancelled_at   the WHOLE event is off, forever. The page stays and
//                         says Annulé. src/pages/evenements/[slug].astro only
//                         ever asks Boolean(cancelled_at) -- the timestamp is
//                         a flag, never a date anyone reads.
//   event_exceptions      ONE occurrence, by DATE, with no time. Cancelled
//                         ones are still rendered, flagged, because "pas de
//                         practica le 15 août" tells a reader more than a week
//                         that silently is not there.
//
// `moved` relocates an occurrence to moved_starts_at and keeps the original as
// previousStart for schema.org. Both kinds are handled by src/lib/occurrences.js.
// ---------------------------------------------------------------------------

async function del(path) {
  // No body: DELETE with one is accepted by some servers and rejected by
  // others, and PostgREST takes its filter from the query string regardless.
  return send((s) => fetch(`${REST}/${path}`, {
    method: 'DELETE',
    headers: headers(s, { Prefer: 'return=representation' }),
  }));
}

export const listExceptions = (eventId) =>
  select('event_exceptions?select=occurrence_date,kind,note,moved_starts_at,tdjs' +
         `&event_id=eq.${encodeURIComponent(eventId)}&order=occurrence_date.asc`);

/**
 * Write one date's row whether or not it already exists.
 *
 * ONE CALL AND NOT read-then-insert-or-patch, because the pair that decides
 * which branch to take is the PRIMARY KEY: `resolution=merge-duplicates`
 * makes PostgREST issue an upsert on (event_id, occurrence_date) and the
 * database settles it. The alternative races with itself -- two tabs, or one
 * impatient hand -- and loses with a 409 nobody can act on.
 *
 * The grid above it writes a whole row each time rather than a patch, which
 * is why merge-duplicates is safe here: there is no field it could leave
 * behind from a previous version of the row.
 */
export const upsertException = (row) =>
  write('POST', 'event_exceptions', row, 'resolution=merge-duplicates');

/**
 * Keyed by (event_id, occurrence_date) -- the pair content.config.ts also uses
 * as the collection id, so it is the identity of an exception everywhere.
 */
// ---------------------------------------------------------------------------
// Deleting an event.
//
// `events_member_delete` (20260828190100) is
//
//     using (is_member(organizer_id) and status <> 'approved')
//
// so the database refuses to delete a PUBLISHED event however this is called.
// That is not an oversight to work around: an approved event has a permalink
// people have shared, and taking it off the agenda is cancellation, which is a
// column. mayDelete() in validate.js mirrors the status half so the button can
// explain itself before the round trip.
//
// An admin could delete anything (`events_admin_delete`), and this deliberately
// does not offer that. The editor should not make it easier to break a link
// than to cancel an event.
//
// THE FLYER IS A SEPARATE DELETE. Nothing cascades from Postgres into Storage,
// so a row removed on its own leaves its object in the bucket: invisible,
// unreferenced, still stored. deleteEventImage is called after the row, in that
// order -- the row is what was asked for, and an orphaned object is a mess
// rather than a loss, whereas an object removed before a row that then survives
// leaves a row pointing at nothing.
// ---------------------------------------------------------------------------
export const deleteEvent = (id) =>
  del(`events?id=eq.${encodeURIComponent(id)}`);

export const removeException = (eventId, occurrenceDate) =>
  del(`event_exceptions?event_id=eq.${encodeURIComponent(eventId)}` +
      `&occurrence_date=eq.${encodeURIComponent(occurrenceDate)}`);

// ---------------------------------------------------------------------------
// Organizers: read one, update one.
//
// NO CREATE, and that is the database's decision rather than an omission.
// `authenticated` holds no INSERT and no DELETE grant on public.organizers at
// all -- 20260828190100_rls_policies.sql says so out loud -- so even the admin
// policy cannot be exercised from a user token. Creating an organizer is the
// dashboard or service_role. A "New organizer" button would 403 every time.
//
// WHO MAY UPDATE. `organizers_owner_update` requires is_owner(id), which is
// role = 'owner' in organizer_members -- an EDITOR member cannot save, even
// though they can read the row and create events for it. `organizers_admin_all`
// is OR'd on top, so an admin may edit any organizer. The form asks the
// database both questions rather than inferring either.
//
// ORGANIZER_WRITABLE mirrors the column grant, which is narrower than the
// table. Absent on purpose: `id` and `slug`, because both are URLs and a
// permalink that moves is a broken link -- 20260828190100 puts that reason in
// the grant itself.
// ---------------------------------------------------------------------------

export const ORGANIZER_WRITABLE = [
  'name', 'website', 'instagram', 'facebook', 'tiktok',
  // PRIVATE. Readable by members, never in organizers_public, never built.
  'email', 'phone',
  // PUBLIC, and only with a consent timestamp beside them -- the database
  // refuses the value otherwise (organizers_contact_*_needs_consent).
  'contact_email', 'contact_phone',
  'contact_email_consent_at', 'contact_phone_consent_at',
];

export const getOrganizer = (id) =>
  select(`organizers?select=id,slug,${ORGANIZER_WRITABLE.join(',')}` +
         `&id=eq.${encodeURIComponent(id)}`).then((rows) => rows?.[0] ?? null);

export const updateOrganizer = (id, fields) =>
  write('PATCH', `organizers?id=eq.${encodeURIComponent(id)}`, fields)
    .then((rows) => rows?.[0] ?? null);

/** Is this caller an OWNER of that organizer? Asked, never inferred. */
export const isOwner = (id) => rpc('is_owner', { org: id });

// ---------------------------------------------------------------------------
// Members of an organizer.
//
// THE EMAIL IS THE WHOLE POINT. organizer_members.user_id references
// auth.users, which PostgREST cannot see, so adding somebody meant looking up
// their uid in the dashboard. These two RPCs (20261003120000) are SECURITY
// DEFINER and check is_owner/is_admin themselves.
//
// REMOVAL IS NOT AN RPC: `authenticated` has had DELETE on organizer_members
// all along under members_owner_write, and the listing supplies the uid.
// t50_members_keep_an_owner still refuses to leave an organizer ownerless.
// ---------------------------------------------------------------------------
export const listMembers = (org) =>
  rpc('organizer_member_emails', { p_organizer: org });

export const addMember = (org, email, role) =>
  rpc('add_organizer_member', { p_organizer: org, p_email: email, p_role: role });

export const removeMember = (org, userId) =>
  del(`organizer_members?organizer_id=eq.${encodeURIComponent(org)}`
      + `&user_id=eq.${encodeURIComponent(userId)}`);

// ---------------------------------------------------------------------------
// Event images: upload one object into the event-images bucket.
//
// NOT PostgREST. Storage is a different API on the same origin, so `send()`'s
// 401-retry-after-refresh still applies but `headers()`'s PostgREST bits do
// not -- Prefer and Content-Type here describe a binary body, not a row.
//
// WHO MAY WRITE. The bucket policy is
//
//     is_member(uuid_or_null((storage.foldername(name))[1]))
//
// so the FIRST path segment must be an organizer this caller belongs to. That
// is why image.js computes the path from the event rather than accepting one:
// a typed path could be refused for a reason nothing on screen explained.
//
// UPSERT, deliberately. Without it a second upload of the same filename 409s,
// and replacing a flyer with a corrected version under the same name is the
// ordinary case. With it, the stored object is replaced and image_path does
// not change -- so the row needs no edit and the next build re-downloads by
// the same path.
//
// WHAT THIS DOES NOT DO: delete the previous object when a DIFFERENT filename
// is uploaded. The old object stays in the bucket, unreferenced. Deleting it
// would mean destroying a file that the SAVED row may still point at, because
// the form does not write image_path until the person presses save. An orphan
// in a private 5 MB-per-object bucket is the cheaper mistake.
// ---------------------------------------------------------------------------

const STORAGE = `${SUPABASE_URL}/storage/v1/object/event-images`;

/**
 * Remove one object from the private bucket.
 *
 * The policy is the same `is_member((storage.foldername(name))[1])` that guards
 * the upload, so this can only reach a folder belonging to an organizer the
 * caller is a member of.
 */
export async function deleteEventImage(storagePath) {
  return send((s) => fetch(`${STORAGE}/${storagePath}`, {
    method: 'DELETE',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${s.access_token}`,
    },
  }));
}

export async function uploadEventImage(storagePath, file) {
  return send((s) => fetch(`${STORAGE}/${storagePath}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${s.access_token}`,
      'Content-Type': file.type,
      'x-upsert': 'true',
    },
    body: file,
  }));
}
