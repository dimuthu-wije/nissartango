// Create and edit an event.
//
// `/event/` creates, `/event/?id=<uuid>` edits. One form for both, because the
// writable column set is identical — 21 columns, granted at column level, so
// `status`, `slug`, `review_note` and `needs_review` are not expressible here
// no matter what this file does.
//
// WHAT THIS FORM CANNOT DO, and should not pretend to: publish. The insert
// policy is
//
//     is_member(organizer_id) AND status = 'pending' AND created_by = auth.uid()
//
// so every event created here arrives PENDING, the maintainer's own included.
// The queue is what publishes. That is why there is no "publish" control and
// no status field — not because they were left out, but because the database
// would refuse them.
//
// VALIDATION LIVES IN validate.js, with the constraint names it mirrors
// written beside each rule. It is not the enforcement and must never be
// mistaken for it — it exists so a person is told before a round trip. If it
// and the database ever disagree, the database is right.

import { getSession, hasSession, claimsOf } from '/auth.js';
import {
  myOrganizers, allEvents, getEvent, createEvent, updateEvent,
  listExceptions, upsertException, removeException, uploadEventImage,
  deleteEvent, deleteEventImage, AuthExpired,
} from '/api.js';
import { ALLOWED, checkImage, storagePathFor } from '/image.js';
import { zonedToInstant, partsInZone } from '/zone.js';
import { FORMATS, formatsOf } from '/format.js';
import { expand } from '/occurrences.js';   // verbatim copy; see its header
import { validate, mayDelete } from '/validate.js';
import '/banner.js';
import { adminOnly } from '/admin-only.js';   // also, on import: the footer link
import { isPending, pendingBox } from '/pending.js';
import '/signout-button.js';   // side effect: names the project when it is not production

// {value, label}: the VALUE is the slug the database stores and constrains and
// is never translated; only the word on screen is French. The recurrence
// wording matches RECURRENCE_LABELS in src/lib/occurrences.js, so the editor
// and the site say the same thing about the same event; 'none' has no label
// there because the site never prints one for a single date.
//
// The formats list is NOT here: it is FORMATS, imported from /format.js, which
// is a verbatim copy of src/lib/format.js. It was a fourth copy of the same
// seven labels -- here, in queue.js, in src/lib/content.ts and in the
// migration -- and tests/format.test.js now binds two of those together.
// Mirrors events_payment_methods_known. The VALUE is the slug the database
// stores and constrains; the label is French and lives only here and in
// src/lib/content.ts's PAYMENT_LABELS. Adding one means the migration first --
// the CHECK refuses anything not in its list, whatever this array says.
const PAYMENT_METHODS = [
  { value: 'especes', label: 'Espèces' },
  { value: 'cb', label: 'Carte bancaire' },
  { value: 'cheque', label: 'Chèque' },
  { value: 'virement', label: 'Virement' },
];

const RECURRENCES = [
  { value: 'none', label: 'Une seule date' },
  { value: 'weekly', label: 'Chaque semaine' },
  { value: 'biweekly', label: 'Toutes les deux semaines' },
  { value: 'monthly', label: 'Chaque mois' },
];

// A short list, not every zone the database accepts. `events_validate` checks
// against pg_timezone_names, so anything here is valid; the point of a short
// list is that a typo is impossible rather than caught. Buenos Aires because
// this is a tango site and a stage abroad is plausible.
const TIMEZONES = [
  'Europe/Paris', 'Europe/London', 'Europe/Madrid', 'Europe/Rome',
  'Europe/Berlin', 'Europe/Lisbon', 'America/Argentina/Buenos_Aires', 'UTC',
];

// Same map as queue.js. The VALUE is the database enum; only the word changes.
const STATUS_LABELS = {
  pending: 'en attente', approved: 'approuvé', rejected: 'rejeté',
};

const out = () => document.querySelector('#out');
const pad = (n) => String(n).padStart(2, '0');

const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};

const box = (cls, title, detail) => {
  const b = el('div', null, `box ${cls}`);
  if (title) b.appendChild(el('h2', title));
  if (detail) b.appendChild(el('p', detail));
  return b;
};

// --- wall clock <-> instant -------------------------------------------------
//
// `<input type="datetime-local">` speaks naive wall-clock time with no zone.
// The database stores an absolute instant. Converting between them is the one
// genuinely easy thing to get wrong here, which is why zone.js is a verbatim
// copy of the tested original rather than something written again.

/** "2027-01-15T20:00" in `tz`  ->  ISO instant for the database. */
function inputToInstant(value, tz) {
  if (!value) return null;
  const [d, t = '00:00'] = value.split('T');
  const [year, month, day] = d.split('-').map(Number);
  const [hour, minute] = t.split(':').map(Number);
  return zonedToInstant({ year, month, day, hour, minute }, tz).toISOString();
}

/** An instant from the database  ->  "2027-01-15T20:00" as read in `tz`. */
function instantToInput(iso, tz) {
  if (!iso) return '';
  const p = partsInZone(new Date(iso), tz);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** The calendar date of an instant in `tz` — what recurrence_end compares to. */
function instantToDate(iso, tz) {
  if (!iso) return '';
  const p = partsInZone(new Date(iso), tz);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

// --- field construction -----------------------------------------------------

const fields = new Map();

function field(name, labelText, control, { hint, required } = {}) {
  const wrap = el('div', null, 'field');
  const label = el('label', labelText + (required ? ' *' : ''));
  label.setAttribute('for', name);
  control.id = name;
  control.name = name;
  wrap.append(label, control);
  if (hint) wrap.appendChild(el('p', hint, 'hint'));
  const err = el('p', null, 'field-error');
  err.hidden = true;
  wrap.appendChild(err);
  fields.set(name, { control, err, wrap });
  return wrap;
}

const input = (type, attrs = {}) => Object.assign(el('input'), { type, ...attrs });

function selectOf(options, value) {
  const s = el('select');
  for (const o of options) {
    const opt = el('option', o.label ?? o);
    opt.value = o.value ?? o;
    if ((o.value ?? o) === value) opt.selected = true;
    s.appendChild(opt);
  }
  return s;
}

/**
 * A checkbox set as ONE field, registered in `fields` like any other control.
 *
 * Extracted when `formats` needed the same control `payment_methods` already
 * had. Two copies of twenty lines of DOM is how the second one ends up subtly
 * different from the first.
 *
 * The group's error <p> is appended to the wrapper, which the hand-rolled
 * payment block did NOT do -- it built `el('p')` and left it detached, so a
 * validation message aimed at payment_methods was written into a node that was
 * never in the document. Nothing aimed one there yet; `formats` does.
 */
function checkboxSet(name, labelText, options, chosen, { hint, required } = {}) {
  const wrap = el('div', null, 'field');
  wrap.appendChild(el('label', labelText + (required ? ' *' : '')));
  const boxes = el('div', null, 'checks');
  const already = new Set(chosen ?? []);
  for (const { value, label } of options) {
    const id = `${name}_${value}`;
    const cb = input('checkbox', { value });
    cb.id = id;
    cb.checked = already.has(value);
    const lab = el('label', label);
    lab.setAttribute('for', id);
    const one = el('div', null, 'check');
    one.append(cb, lab);
    boxes.appendChild(one);
  }
  wrap.appendChild(boxes);
  if (hint) wrap.appendChild(el('p', hint, 'hint'));
  const err = el('p', null, 'field-error');
  err.hidden = true;
  wrap.appendChild(err);
  fields.set(name, { control: boxes, err, wrap });
  return wrap;
}

/**
 * The extra days of a multi-day event: a list of date inputs you can grow.
 *
 * A REPEATABLE LIST, not a comma-separated text box, because these are dates:
 * "13, 14, 15/11", "13/11, 14/11, 15/11" and "2026-11-13…" are all things
 * someone would reasonably type, and a date input removes the question. It also
 * gets the platform's own picker and locale on a phone.
 *
 * NOTHING IS PRE-ADDED. An empty list is the ordinary case, and three blank
 * date inputs on every form would look like three things needing filled in.
 */
function datesField(existing) {
  const wrap = el('div', null, 'field');
  wrap.appendChild(el('label', 'Autres dates'));
  const rows = el('div', null, 'dates');

  const addRow = (value = '') => {
    const row = el('div', null, 'date-row');
    const d = input('date', { value });
    const rm = el('button', 'Retirer', 'btn btn-quiet btn-small');
    rm.type = 'button';
    rm.addEventListener('click', () => { row.remove(); sync(); });
    row.append(d, rm);
    rows.appendChild(row);
    return d;
  };

  const add = el('button', 'Ajouter une date', 'btn btn-quiet');
  add.type = 'button';
  add.addEventListener('click', () => { addRow().focus(); });

  const hint = el('p', null, 'hint');
  const err = el('p', null, 'field-error');
  err.hidden = true;
  wrap.append(rows, add, hint, err);

  for (const value of existing?.extra_dates ?? []) addRow(value);

  // Disabled rather than hidden when the event repeats -- the same choice
  // recurrence_end makes just above, so the rule is visible instead of the
  // control mysteriously not existing. The database agrees:
  // events_extra_dates_need_single_date refuses the combination, because two
  // date generators on one row is a thing no reader could reason about.
  function sync() {
    const single = fields.get('recurrence')?.control.value === 'none';
    add.disabled = !single;
    for (const d of rows.querySelectorAll('input[type=date]')) d.disabled = !single;
    hint.textContent = single
      ? 'Pour un stage sur plusieurs jours : un seul événement, une entrée par '
        + 'journée supplémentaire, chacune à la même heure que le début. '
        + 'Si la durée change d\'un jour à l\'autre, laissez « Durée » vide et '
        + 'détaillez l\'horaire dans la description.'
      : 'Réservé aux événements à date unique — un événement récurrent a déjà '
        + 'ses dates. Choisissez « Une seule date » ci-dessus pour les activer.';
  }

  fields.set('extra_dates', { control: rows, err, wrap, sync });
  return wrap;
}

/** The dates entered: non-empty, de-duplicated, in order. */
const datesIn = (name) => [...new Set(
  [...(fields.get(name)?.control.querySelectorAll('input[type=date]') ?? [])]
    .map((d) => d.value.trim()).filter(Boolean),
)].sort();

/**
 * The ticked values, in the order the OPTIONS declared them rather than the
 * order they were clicked -- so two events with the same answer store the same
 * array and the content checksum does not move for a reordering.
 */
const ticked = (name) => [...(fields.get(name)?.control
  .querySelectorAll('input[type=checkbox]') ?? [])]
  .filter((c) => c.checked).map((c) => c.value);

// Empty for a field that is not on this form, rather than a TypeError. The
// cancellation controls are edit-mode only, so `val('cancellation_note')` has
// no entry to read when creating -- and a form that dies on save with
// "cannot read properties of undefined" tells the person nothing.
const val = (n) => fields.get(n)?.control.value.trim() ?? '';
const num = (n) => (val(n) === '' ? null : Number(val(n)));

function showErrors(problems) {
  for (const { err, wrap } of fields.values()) {
    err.hidden = true; err.textContent = ''; wrap.classList.remove('has-error');
  }
  for (const [name, message] of problems) {
    const f = fields.get(name);
    if (!f) continue;
    f.err.textContent = message;
    f.err.hidden = false;
    f.wrap.classList.add('has-error');
  }
  if (problems.length) fields.get(problems[0][0])?.control.focus();
}

function readForm() {
  const tz = val('timezone');
  const startsLocal = fields.get('starts_at').control.value;
  const startsIso = inputToInstant(startsLocal, tz);
  // The cancellation controls exist in EDIT mode only, so this has to cope
  // with their absence rather than assume the field map is complete. Reading
  // `.wasCancelledAt` off an undefined entry threw, which would have made the
  // create form fail on save with a TypeError and no message.
  //
  // The checkbox carries no time of its own. Keep the original stamp when it
  // was already cancelled, so re-saving an edit does not rewrite when the
  // cancellation happened.
  const cancelField = fields.get('cancelled_at');
  const wasCancelled = cancelField?.wasCancelledAt ?? null;
  const cancelledNow = Boolean(cancelField?.control.checked);
  const cancelledIso = cancelledNow ? (wasCancelled ?? new Date().toISOString()) : null;
  // Read once and used twice: `formats` is the column that can describe a class
  // followed by dancing, and `type` is the single-valued one it supersedes.
  const formats = ticked('formats');
  return {
    organizer_id: val('organizer_id'),
    title: val('title'),
    // No `type` beside it since 20261001140000 dropped that column. Writing
    // formats[0] into an enum is what made `soiree` fail on its first use.
    formats,
    timezone: tz,
    starts_at_local: startsLocal,
    starts_at_date: startsIso ? instantToDate(startsIso, tz) : '',
    starts_at: startsIso,
    duration_minutes: num('duration_minutes'),
    recurrence: val('recurrence'),
    recurrence_end: val('recurrence_end') || null,
    // Sorted and de-duplicated on the way out, so two events with the same days
    // store the same array and the content checksum does not move for a
    // reordering. occurrences.js does it again on the way in, because the
    // database can enforce neither.
    extra_dates: datesIn('extra_dates'),
    location_name: val('location_name') || null,
    location_address: val('location_address') || null,
    location_postal_code: val('location_postal_code') || null,
    city: val('city'),
    // WHY IT IS SPLIT AT ALL, since the page just joins it back with commas:
    // each name becomes its own schema.org Person in the event's JSON-LD
    // (`performer`). "Ana & Luis" left whole is ONE performer with that name,
    // which is wrong in the structured data even though the page looks right.
    //
    // Comma, ampersand and slash all separate, because people type all three
    // and the old hint could only ask. " et " is deliberately NOT a separator:
    // it appears inside real names far too easily to guess at.
    //
    // `teachers` is NOT NULL with a '{}' default, so an empty field must send
    // [] and never null.
    teachers: val('teachers').split(/\s*[,&/]\s*/).map((s) => s.trim()).filter(Boolean),
    // Same shape, same splitters, same reason: NOT NULL with a '{}'
    // default, so an empty field must send [] rather than null.
    tdjs: val('tdjs').split(/\s*[,&/]\s*/).map((s) => s.trim()).filter(Boolean),
    price_full: num('price_full'),
    price_member: num('price_member'),
    price_note: val('price_note') || null,
    payment_methods: ticked('payment_methods'),
    signup_url: val('signup_url') || null,
    image_path: val('image_path') || null,
    body: fields.get('body').control.value.trim() || null,
    // validate.js checks cancellation_note against this, so it has to be
    // truthy-when-cancelled in the same way the old datetime field was.
    cancelled_at_local: cancelledNow ? 'yes' : '',
    cancelled_at: cancelledIso,
    cancellation_note: val('cancellation_note') || null,
  };
}

/** Only the columns the database will accept. */
function payload(v) {
  const { starts_at_local, starts_at_date, cancelled_at_local, ...rest } = v;
  return rest;
}

// --- the page ---------------------------------------------------------------

/**
 * @param organizers  what this caller may create for
 * @param existing    values to prefill: the event being edited, OR the one
 *                    being copied, OR null
 * @param isEdit      whether this form UPDATES. A copy has values and is a
 *                    CREATE, so truthiness of `existing` cannot decide it --
 *                    doing that put the cancellation section on a copy and
 *                    sent imageField down its edit branch, where the template's
 *                    deliberately-absent id made storagePathFor throw.
 */
function buildForm(organizers, existing, isEdit = Boolean(existing)) {
  const tz = existing?.timezone ?? 'Europe/Paris';
  const form = el('form', null, 'event-form');
  fields.clear();

  // NATIVE VALIDATION OFF, deliberately, and validate.js is the authority.
  //
  // It mirrors the CHECK constraints on public.events with the constraint
  // names written beside each rule, and reports in French next to the field.
  // The browser's constraint validation duplicates a subset of that, reports
  // in a bubble this page does not control, in the browser's locale rather
  // than the site's — and blocks the submit event before our handler runs, so
  // a value it dislikes produces no message of ours at all.
  //
  // Concretely: step="1" on the price fields makes 12,50 step-mismatched.
  // Without this, entering a price with centimes would make the save button do
  // nothing visible.
  form.noValidate = true;

  // Same shape as organizer.js's: a heading, and an optional line under it for
  // a section whose rule is not obvious from the field labels.
  const section = (title, note) => {
    form.appendChild(el('h3', title, 'section'));
    if (note) form.appendChild(el('p', note, 'hint'));
  };

  section('Quoi et qui');
  form.appendChild(field('organizer_id', 'Organisateur',
    selectOf(organizers.map((o) => ({ value: o.id, label: o.name })), existing?.organizer_id),
    { required: true }));

  /* UNE FICHE VIDE NE BLOQUE PAS, elle se signale. Décidé le 2026-10-15 après
     avoir pesé le blocage : refuser la création tant que la fiche est vide
     arrête aussi l'organisateur pressé, un soir de date limite, pour une
     information que personne n'attend ce soir-là. Un événement publié sans
     coordonnées vaut mieux qu'un événement non publié.
  
     CE QU'ELLE RÉCLAME EST UNE FAÇON D'ÊTRE TROUVÉ, pas un champ précis : site,
     Instagram, Facebook, TikTok ou e-mail public — un seul suffit. C'est le
     résultat qui compte, et il est visible : la page d'un événement n'affiche
     aujourd'hui qu'un nom pour El Gato Tanguero et pour Rosa Gervasi, parce
     qu'aucun des deux n'a rempli quoi que ce soit.
  
     ELLE SUIT LE SELECT. Un avertissement portant sur une autre fiche que celle
     qu'on est en train de remplir serait pire que pas d'avertissement : on
     corrigerait la mauvaise. */
  const cardNotice = el('div');
  form.appendChild(cardNotice);

  const REACHABLE = ['website', 'instagram', 'facebook', 'tiktok', 'contact_email'];
  const refreshCardNotice = () => {
    const chosen = organizers.find((o) => o.id === fields.get('organizer_id').control.value);
    const empty = chosen && REACHABLE.every((k) => !chosen[k]);
    if (!empty) return cardNotice.replaceChildren();
    // `bad` et non `idle`: demandé rouge le 2026-10-15, pour que ce soit vu.
    // Mesuré avant de changer, parce que .box.bad a déjà caché un défaut de
    // contraste dans ce projet -- le titre donne 7.24:1 en clair et 7.52:1 en
    // sombre, et le corps 16:1 dans les deux. Le défaut d'alors était du blanc
    // SUR un fond --bad, une autre combinaison, et c'est pourquoi --bad-fg
    // existe. Rien ici ne s'en approche.
    const b = box('bad', 'La fiche de cet organisateur est vide.',
      'Aucun site, aucun réseau, aucun e-mail public — la page de vos événements '
      + 'n\'affichera que le nom. Vous pouvez publier quand même ; un seul de ces '
      + 'champs suffit à rendre la page utile.');
    const a = el('a', `Compléter la fiche de ${chosen.name}`);
    a.href = `/organizer/?id=${encodeURIComponent(chosen.id)}`;
    b.appendChild(el('p')).appendChild(a);
    cardNotice.replaceChildren(b);
  };
  fields.get('organizer_id').control.addEventListener('change', refreshCardNotice);
  refreshCardNotice();
  form.appendChild(field('title', 'Titre',
    input('text', { value: existing?.title ?? '', maxLength: 200 }), { required: true }));
  // CHECKBOXES, not a select, because an evening is often a class AND then
  // dancing -- and the select could only say one. `formatsOf` falls back to the
  // superseded `type` column, which is what the eleven events created before
  // this migration still carry.
  //
  // NOTHING IS TICKED BY DEFAULT. The select defaulted to Milonga, so a form
  // saved without touching this field published an event as a milonga because
  // nobody chose. An unanswered question should be refused, not guessed.
  form.appendChild(checkboxSet('formats', 'Type', FORMATS,
    formatsOf(existing ?? {}), {
      required: true,
      // The hint carries the RULE and not just the possibility, because
      // validate() refuses `cours` alone (events_cours_not_alone,
      // 2026-12-10) and a refusal a reader could have avoided is a
      // refusal the form owed them in advance.
      hint: 'Plusieurs si la soirée en combine — une practica puis une '
          + 'milonga, un spectacle puis une soirée. Un cours ne se coche '
          + 'jamais seul : il accompagne ce qui a lieu autour.',
    }));
  // Teachers are part of "who", and moving prices out of "Détails" had left
  // that section holding this one field under a heading that said nothing.
  form.appendChild(field('teachers', 'Professeurs',
    input('text', { value: (existing?.teachers ?? []).join(', ') }),
    { hint: 'Ana, Luis — ou « Ana & Luis », ou « Ana / Luis ».' }));
  // tDJ(s), beside the teachers because both answer "who", 2026-12-11. The
  // LABEL keeps its lowercase t: tDJ is how the word is written in tango and
  // the agenda prints it that way, so the form must not teach a different
  // spelling than the page shows.
  //
  // Optional, and empty is an answer: most events have no tDJ -- only a
  // milonga or a soirée does -- so the templates render nothing at all rather
  // than a label with a dash after it.
  form.appendChild(field('tdjs', 'tDJ(s)',
    input('text', { value: (existing?.tdjs ?? []).join(', ') }),
    { hint: 'Un ou plusieurs — « Paola », « Paola, Marco ». Laissez vide si '
          + 'vous ne le savez pas encore : rien ne sera affiché.' }));

  section('Quand');
  form.appendChild(field('starts_at', 'Début',
    input('datetime-local', { value: instantToInput(existing?.starts_at, tz) }),
    { required: true, hint: 'Heure locale.' }));
  // FOLDED AWAY, because every event so far is in France and the column
  // defaults to Europe/Paris in the database anyway. It stays a real field --
  // readForm sends it, and `events_validate` checks it against
  // pg_timezone_names -- but it is not worth a line of the form for a value
  // that is right by default.
  //
  // Open by default when it is NOT Europe/Paris: a stage in Buenos Aires is
  // exactly the case where hiding the field would hide the thing that matters.
  const tzField = field('timezone', 'Fuseau horaire',
    selectOf(TIMEZONES.includes(tz) ? TIMEZONES : [tz, ...TIMEZONES], tz));
  const tzWrap = el('details', null, 'tz');
  const tzSummary = el('summary', tz === 'Europe/Paris'
    ? 'Fuseau horaire : Europe/Paris' : `Fuseau horaire : ${tz}`);
  tzWrap.append(tzSummary, tzField);
  tzWrap.open = tz !== 'Europe/Paris';
  fields.get('timezone').control.addEventListener('change', (e) => {
    tzSummary.textContent = `Fuseau horaire : ${e.target.value}`;
  });
  form.appendChild(tzWrap);
  form.appendChild(field('duration_minutes', 'Durée (minutes)',
    input('number', { value: existing?.duration_minutes ?? '', min: 1, max: 10080, step: 1 })));
  form.appendChild(field('recurrence', 'Récurrence',
    selectOf(RECURRENCES, existing?.recurrence ?? 'none')));
  form.appendChild(field('recurrence_end', 'Jusqu\'au',
    input('date', { value: existing?.recurrence_end ?? '' })));
  form.appendChild(datesField(existing));

  section('Où');
  form.appendChild(field('location_name', 'Lieu',
    input('text', { value: existing?.location_name ?? '' })));
  form.appendChild(field('location_address', 'Adresse',
    input('text', { value: existing?.location_address ?? '' })));
  form.appendChild(field('location_postal_code', 'Code postal',
    input('text', { value: existing?.location_postal_code ?? '', inputMode: 'numeric', maxLength: 5 }),
    { hint: 'Cinq chiffres.' }));
  form.appendChild(field('city', 'Ville',
    input('text', { value: existing?.city ?? 'Nice' }), { required: true }));

  // Prices get their own section rather than sitting among teachers, links and
  // the flyer: three fields that answer one question, and the one a reader
  // looks for second after the date.
  //
  // step: '1', so the arrows move by a whole euro. They moved by a CENTIME,
  // which is a silly way to get from 10 € to 12 €.
  //
  // 'any' was tried first and is worse: measured in a browser, the arrows then
  // do NOTHING at all, and stepUp() throws "this form element does not have an
  // allowed value step". Stepping by one requires step="1".
  //
  // Which makes 12.50 fail the browser's OWN validity check, and native
  // validation runs before our submit handler — so the form would silently
  // refuse to submit with no message we control. Hence form.noValidate below.
  section('Tarif');
  form.appendChild(field('price_full', 'Tarif',
    input('number', { value: existing?.price_full ?? '', min: 0, step: '1' }),
    { hint: '0 est un tarif : cela affiche « 0 € », pas « gratuit » par défaut.' }));
  form.appendChild(field('price_member', 'Tarif adhérent',
    input('number', { value: existing?.price_member ?? '', min: 0, step: '1' })));
  form.appendChild(field('price_note', 'Note sur le tarif',
    input('text', { value: existing?.price_note ?? '' }),
    { hint: '« au chapeau », « gratuit pour les étudiants », « 15 € les deux soirs », « prix libre »' }));

  // CHECKBOXES, which is also why the database has no distinctness constraint:
  // a checkbox set cannot contain the same value twice.
  //
  // Nothing ticked means "not said" and renders nothing on the site. It does
  // NOT mean cash only -- defaulting to that would publish a claim no
  // organizer made.
  form.appendChild(checkboxSet('payment_methods', 'Moyens de paiement acceptés',
    PAYMENT_METHODS, existing?.payment_methods,
    { hint: 'Laissez tout décoché si vous ne voulez pas le préciser.' }));

  section('Détails pratiques');
  form.appendChild(field('signup_url', 'Lien d\'inscription',
    input('url', { value: existing?.signup_url ?? '' }), { hint: 'http:// ou https://' }));
  form.appendChild(imageField(existing, isEdit));
  const body = el('textarea');
  body.rows = 5;
  body.value = existing?.body ?? '';
  form.appendChild(field('body', 'Description', body));

  // EDIT MODE ONLY. Cancelling something that does not exist yet is not a
  // state the schema has: `cancelled_at` is set ON an event, and an event
  // created already-cancelled would go straight into the queue asking to be
  // approved as cancelled. The control was on the create form for no better
  // reason than that both forms were built from one function.
  //
  // A CHECKBOX, not a date. cancelled_at is lifecycle state stored as a
  // timestamp: the site only ever asks Boolean(cancelled_at), so the hour is
  // never read by anything. Ticking stamps now(); unticking nulls it.
  //
  // To cancel ONE DATE of a repeating event, use Exceptions instead.
  if (isEdit) {
    section('Annuler tout l\'événement');
    const cancelBox = input('checkbox');
    cancelBox.checked = Boolean(existing.cancelled_at);
    const cancelWrap = field('cancelled_at', 'Cet événement est annulé', cancelBox, {
      hint: existing.cancelled_at
        ? `Annulé le ${instantToInput(existing.cancelled_at, tz).replace('T', ' ')}.`
        : 'Toutes ses dates. Pour une seule, utilisez les Exceptions ci-dessous.',
    });
    cancelWrap.classList.add('field-check');
    fields.get('cancelled_at').wasCancelledAt = existing.cancelled_at ?? null;
    form.appendChild(cancelWrap);
    form.appendChild(field('cancellation_note', 'Motif',
      input('text', { value: existing.cancellation_note ?? '' }),
      { hint: 'Nécessite la case ci-dessus cochée.' }));
  }

  // Recurrence end only makes sense for a series. Disabled rather than hidden,
  // so the rule is visible instead of the control mysteriously not existing.
  const rec = fields.get('recurrence').control;
  const recEnd = fields.get('recurrence_end').control;
  const syncRecurrence = () => {
    recEnd.disabled = rec.value === 'none';
    if (recEnd.disabled) recEnd.value = '';
  };
  const syncDates = fields.get('extra_dates').sync;
  rec.addEventListener('change', () => { syncRecurrence(); syncDates(); });
  syncRecurrence();
  syncDates();

  return form;
}

async function save(existing, statusEl, submitEl) {
  const v = readForm();
  const problems = validate(v);
  showErrors(problems);
  if (problems.length) {
    statusEl.textContent = `${problems.length} point${problems.length > 1 ? 's' : ''} à corriger.`;
    return;
  }

  // A flyer chosen on the CREATE form, waiting for an id to exist.
  const picker = fields.get('image_path')?.pendingPicker;
  const pendingFile = picker?.files?.[0] ?? null;
  if (pendingFile) {
    const imageProblems = checkImage(pendingFile);
    if (imageProblems.length) {
      statusEl.textContent = imageProblems.join(' ');
      return;
    }
  }

  submitEl.disabled = true;
  statusEl.textContent = existing ? 'Enregistrement…' : 'Création…';
  try {
    let row = existing
      ? await updateEvent(existing.id, payload(v))
      : await createEvent(payload(v));

    // THE SECOND STEP, and it is deliberately after the row exists rather
    // than folded into it: the storage path contains the event's id.
    //
    // A failure here must NOT read as a failed save. The event is created and
    // approved-able; only the flyer is missing, and the fix is to reopen it
    // and upload again. Saying "Refusé" would send someone looking for an
    // event that is already there.
    if (pendingFile && row?.id) {
      statusEl.textContent = 'Téléversement de l\'affiche…';
      try {
        const target = storagePathFor(row.organizer_id, row.id, pendingFile.name);
        await uploadEventImage(target, pendingFile);
        row = await updateEvent(row.id, { image_path: target }) ?? row;
      } catch (imgErr) {
        if (imgErr instanceof AuthExpired) throw imgErr;
        renderSaved(row, !existing,
          `L'événement est créé, mais l'affiche n'a pas pu être téléversée : `
          + `${imgErr.message}. Rouvrez-le pour réessayer.`);
        return;
      }
    }

    renderSaved(row, !existing);
  } catch (err) {
    if (err instanceof AuthExpired) return renderExpired();
    submitEl.disabled = false;
    // The database's own words. A CHECK constraint or a trigger naming the
    // rule is more useful than anything this page could paraphrase.
    statusEl.textContent = `Refusé : ${err.message}`;
  }
}

/**
 * Deleting the event. Shown for every saved event, including the ones that
 * cannot be deleted.
 *
 * SHOWN RATHER THAN HIDDEN when the event is published, for the same reason
 * recurrence_end is disabled rather than removed: a control that silently does
 * not exist teaches nobody the rule. `events_member_delete` refuses a
 * published event because its permalink has been shared, and saying so is more
 * use than an empty space where a button might have been.
 *
 * TWO STEPS, NOT confirm(). A native dialog is one keypress from dismissed and
 * cannot say which event it means; this names the title and requires a second,
 * differently-labelled click. There is no undo -- the row is gone and the slug
 * is free again -- so the second button is the only thing standing in front of
 * that.
 */
function deleteSection(existing) {
  const b = box('idle', 'Supprimer définitivement');

  if (!mayDelete(existing.status)) {
    b.appendChild(el('p',
      'Un événement publié ne peut pas être supprimé : son lien a pu être '
      + 'partagé, et une page qui disparaît casse ce lien. Pour le retirer de '
      + 'l\'agenda, cochez « Cet événement est annulé » ci-dessus — il reste en '
      + 'ligne, marqué annulé, avec son motif.', 'note'));
    return b;
  }

  const status = el('p', null, 'note');
  const actions = el('div', null, 'actions');
  const start = el('button', 'Supprimer cet événement', 'btn btn-quiet');
  start.type = 'button';

  const confirmBtn = el('button', 'Oui, supprimer définitivement', 'btn btn-danger');
  confirmBtn.type = 'button';
  const back = el('button', 'Annuler', 'btn btn-quiet');
  back.type = 'button';
  const confirmWrap = el('div', null, 'actions');
  confirmWrap.append(confirmBtn, back);
  confirmWrap.hidden = true;

  start.addEventListener('click', () => {
    start.hidden = true;
    confirmWrap.hidden = false;
    status.textContent = `« ${existing.title} » et son affiche seront supprimés. `
      + 'Cette action est définitive.';
    confirmBtn.focus();
  });

  back.addEventListener('click', () => {
    confirmWrap.hidden = true;
    start.hidden = false;
    status.textContent = '';
  });

  confirmBtn.addEventListener('click', async () => {
    confirmBtn.disabled = back.disabled = true;
    status.textContent = 'Suppression…';
    try {
      // The row first: it is what was asked for. See the comment on
      // deleteEvent in api.js for why this order and not the other.
      await deleteEvent(existing.id);

      let orphan = null;
      if (existing.image_path) {
        try {
          await deleteEventImage(existing.image_path);
        } catch (err) {
          // The event IS deleted. Say so, and say what was left behind, rather
          // than reporting a failure that would read as "nothing happened".
          orphan = `${existing.image_path} (${err.message})`;
        }
      }

      const done = box('ok', 'Événement supprimé',
        `« ${existing.title} » n'existe plus.`);
      if (orphan) {
        done.appendChild(el('p',
          `L'affiche est restée dans le stockage : ${orphan}. `
          + 'Rien ne la référence ; elle peut être retirée depuis le tableau de '
          + 'bord Supabase.', 'note bad-text'));
      }
      const links = el('div', null, 'actions');
      const queue = adminOnly(el('a', 'File d\'attente', 'btn'));
      queue.href = '/queue/';
      const fresh = el('a', 'Nouvel événement', 'btn btn-quiet');
      fresh.href = '/event/';
      links.append(queue, fresh);
      done.appendChild(links);
      out().replaceChildren(done);
    } catch (err) {
      if (err instanceof AuthExpired) { renderExpired(); return; }
      confirmBtn.disabled = back.disabled = false;
      status.textContent = `Refusé : ${err.message}`;
      status.className = 'note bad-text';
    }
  });

  actions.appendChild(start);
  b.append(actions, confirmWrap, status);
  return b;
}

function renderSaved(row, created, warning) {
  const b = box(warning ? 'bad' : 'good', created ? 'Créé.' : 'Enregistré.');
  if (warning) b.appendChild(el('p', warning));
  const dl = el('dl');
  const add = (k, v2) => { dl.append(el('dt', k), el('dd', String(v2 ?? '—'))); };
  add('title', row?.title);
  add('slug', row?.slug);
  add('statut', STATUS_LABELS[row?.status] ?? row?.status);
  add('à revoir', row?.needs_review ? 'oui' : 'non');
  b.appendChild(dl);

  b.appendChild(el('p',
    created
      ? 'Créé EN ATTENTE — la politique d\'insertion n\'autorise rien d\'autre, pour personne. ' +
        'Il n\'est pas sur le site tant qu\'il n\'est pas approuvé dans la file d\'attente.'
      : row?.status === 'approved' && row?.needs_review
        ? 'Toujours publié, et signalé à revoir : modifier un événement en ligne ne le ' +
          'retire pas du site, cela le place dans la file d\'attente.'
        : 'Enregistré.',
    'note'));

  // Admin only: a member who has just created a pending event cannot approve
  // it, and sending them to the queue to be told so is the opposite of useful.
  // The line above already says an event is not on the site until it is
  // approved, which is the part that concerns them.
  const queue = adminOnly(el('a', 'Ouvrir la file d\'attente'));
  queue.href = '/queue/';
  queue.className = 'btn';
  const again = el('a', 'En ajouter un autre');
  again.href = '/event/';
  again.className = 'btn';
  const row2 = el('div', null, 'actions');
  row2.append(queue, again);
  b.appendChild(row2);

  out().replaceChildren(b);
}

function renderExpired() {
  const b = box('bad', 'Votre session a expiré.', 'Reconnectez-vous pour continuer.');
  const a = el('a', 'Aller à la connexion'); a.href = '/'; a.className = 'btn';
  b.appendChild(a);
  out().replaceChildren(b);
}

function renderSignedOut() {
  const b = box('idle', 'Non connecté.', 'Seul un membre d\'un organisateur peut ajouter des événements.');
  const a = el('a', 'Se connecter'); a.href = '/'; a.className = 'btn';
  b.appendChild(a);
  out().replaceChildren(b);
}

/**
 * One DATE of a repeating event, cancelled or moved.
 *
 * Edit mode only: an exception is keyed by (event_id, occurrence_date), so
 * there is nothing to attach one to until the event exists. Rendered as its
 * own box rather than as fields, because these are rows in another table with
 * their own lifetime -- adding one is a separate act from saving the event,
 * and pretending otherwise would mean an unsaved form silently holding
 * exceptions that are already in the database.
 */
/**
 * LES DATES — one row per occurrence, from 2026-12-14.
 *
 * REPLACES THE "EXCEPTIONS" SECTION rather than sitting beside it. The key in
 * the database is (event_id, occurrence_date): ONE row per date, carrying the
 * cancellation, the move, the note and now the tDJ. Two interfaces writing
 * that one row would let an organizer cancel a date in one list and give it a
 * DJ in the other, then read two tables telling two stories about a single
 * fact.
 *
 * THE DATES ARE GIVEN, NOT CHOSEN, which the old section had already learned:
 * a free date picker let somebody pick a day the series does not fall on, and
 * the exception then matched nothing and simply never appeared. Here there is
 * no picker left at all.
 *
 * `expand(ev, [], …)` -- the empty array is load-bearing. Given its own
 * exceptions, expand() reports a MOVED occurrence under its NEW date, while
 * occurrence_date is the date the series would have used. Passing them would
 * key rows by a date that does not exist.
 *
 * FUTURE ONLY, and six months out, because that is what expand() answers and
 * what the site itself shows. Both are said on screen: a grid that silently
 * stops at June would send somebody looking for July.
 *
 * SAVED ROW BY ROW, on change, and NOT by the form's Enregistrer button.
 * Twenty-six rows in one submission is one failure away from a half-written
 * season, and each date is independent of every other. The hint says so,
 * because a form with two saving rules has to admit it.
 *
 * AN EMPTY ROW IS DELETED. Normal, no tDJ, no note: there is nothing to
 * store, and every exception row costs a pass through the moderation queue.
 * The database refuses the empty case too (event_exceptions_altered_says_
 * something), so this is the polite half of a rule that is enforced anyway.
 */
function datesSection(ev) {
  const eventId = ev.id;
  const tz = ev.timezone || 'Europe/Paris';
  const seriesTdjs = (ev.tdjs ?? []).join(', ');

  const b = box('idle', 'Les dates',
    'Chaque date de cet événement, sur les six prochains mois. Laissez une '
    + 'ligne vide et elle se déroule normalement. Un tDJ saisi ici REMPLACE '
    + 'celui de l\'événement, pour cette date seulement. '
    + 'Chaque ligne s\'enregistre toute seule : le bouton Enregistrer '
    + 'en haut ne concerne pas cette section.');

  const list = el('div', null, 'dates-grid');
  b.appendChild(list);

  /* THE CONFIRMATION HAS TO SURVIVE THE REDRAW. Each save re-reads the whole
     grid -- the row we hold was built from the form, and the database may
     have had an opinion -- and that redraw destroys the very element that
     just said « Enregistré ». Measured against dev on 2026-12-14: the write
     landed, the row came back correct, and the status line was empty, so the
     only feedback a save gave was that nothing appeared to happen.

     So the message outlives its row: it is kept here by date and re-applied
     to whichever element takes that date's place, then cleared. */
  let flash = null;

  const dateLabel = (key) => {
    const [y, m, d] = key.split('-').map(Number);
    try {
      return new Intl.DateTimeFormat('fr-FR', {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
      }).format(new Date(Date.UTC(y, m - 1, d)));
    } catch { return key; }
  };

  const refresh = async () => {
    let rows;
    try { rows = await listExceptions(eventId); }
    catch (err) {
      if (err instanceof AuthExpired) return renderExpired();
      list.replaceChildren(el('p', `Chargement impossible : ${err.message}`, 'field-error'));
      return;
    }
    const byDate = new Map(rows.map((x) => [x.occurrence_date, x]));

    let dates = [];
    try {
      const now = new Date();
      dates = expand(ev, [], { now }).filter((o) => o.start >= now).map((o) => o.dateKey);
    } catch {
      // A series whose dates cannot be computed must not take the section
      // down: say so once rather than render an empty grid that looks settled.
      list.replaceChildren(el('p', 'Impossible de calculer les dates de cette série.', 'field-error'));
      return;
    }

    list.replaceChildren();
    if (!dates.length) {
      list.appendChild(el('p', 'Aucune date à venir dans les six prochains mois.', 'note'));
      return;
    }

    for (const key of dates) list.appendChild(dateRow(key, byDate.get(key) ?? null));
    flash = null;
  };

  function dateRow(key, x) {
    const row = el('div', null, 'date-row');
    const st = el('span', null, 'date-status');
    if (flash && flash.key === key) {
      st.textContent = flash.text;
      st.className = `date-status ${flash.cls}`;
    }

    row.appendChild(el('span', dateLabel(key), 'date-when'));

    const etat = el('select');
    for (const [v, label] of [['normale', 'Normale'], ['cancelled', 'Annulée'], ['moved', 'Déplacée']]) {
      const o = el('option', label);
      o.value = v;
      etat.appendChild(o);
    }
    etat.value = x && (x.kind === 'cancelled' || x.kind === 'moved') ? x.kind : 'normale';

    const moved = input('datetime-local', {
      value: x && x.moved_starts_at ? instantToInput(x.moved_starts_at, tz) : '',
    });
    moved.hidden = etat.value !== 'moved';

    const tdjs = input('text', {
      value: (x && x.tdjs ? x.tdjs : []).join(', '),
      placeholder: seriesTdjs || 'tDJ',
    });
    const note = input('text', { value: (x && x.note) || '', placeholder: 'note (facultatif)' });

    const save = async () => {
      const names = tdjs.value.split(',').map((s) => s.trim()).filter(Boolean);
      const noteVal = note.value.trim() || null;
      const kindVal = etat.value === 'normale' ? 'altered' : etat.value;

      if (kindVal === 'moved' && !moved.value) {
        st.textContent = 'Une date déplacée a besoin d\'une nouvelle heure.';
        st.className = 'date-status bad-text';
        moved.focus();
        return;
      }
      // NOTHING TO SAY -> NO ROW. Normal, no tDJ, no note.
      const empty = kindVal === 'altered' && !names.length && !noteVal;

      st.textContent = empty ? 'Suppression…' : 'Enregistrement…';
      st.className = 'date-status';
      try {
        if (empty) {
          if (x) await removeException(eventId, key);
        } else {
          await upsertException({
            event_id: eventId,
            occurrence_date: key,          // a DATE. No time, deliberately.
            kind: kindVal,
            note: noteVal,
            moved_starts_at: kindVal === 'moved' ? inputToInstant(moved.value, tz) : null,
            tdjs: names,
          });
        }
        // Re-read rather than trust: the row we hold was built from the form,
        // and the database may have had an opinion (a trigger, a default).
        // `flash` carries the word across that redraw.
        flash = { key, text: empty ? 'Ligne effacée' : 'Enregistré', cls: 'ok-text' };
        await refresh();
      } catch (err) {
        if (err instanceof AuthExpired) return renderExpired();
        st.textContent = `Refusé : ${err.message}`;
        st.className = 'date-status bad-text';
      }
    };

    etat.addEventListener('change', () => {
      moved.hidden = etat.value !== 'moved';
      // A cancelled date has no DJ: nobody plays. Cleared rather than
      // disabled, so what is stored matches what is on screen.
      if (etat.value === 'cancelled') tdjs.value = '';
      save();
    });
    for (const c of [moved, tdjs, note]) c.addEventListener('change', save);

    row.append(etat, moved, tdjs, note, st);
    return row;
  }

  refresh();
  return b;
}

/**
 * The flyer.
 *
 * READ-ONLY IN CREATE MODE, and the reason is the same one the exceptions
 * section has: the storage path contains the event's id, and a new event does
 * not have one until the database assigns it. Offering a file picker that
 * could only fail would be worse than saying so.
 *
 * `image_path` is still the field that gets saved -- the upload only fills it
 * in. Nothing is written to the events row here; press save as usual. That
 * separation is deliberate: an upload that succeeded and a row that was never
 * saved leaves an unreferenced object, which is recoverable, while a row
 * pointing at an object that failed to upload is a broken image on the site.
 */
function imageField(existing, isEdit = Boolean(existing)) {
  const wrap = el('div', null, 'field');
  wrap.appendChild(el('label', 'Affiche'));

  // The saved value. Shown, never typed: image.js builds the path, because the
  // bucket policy checks the first segment against is_member() and a typed
  // path could be refused for a reason nothing on screen explains.
  const pathInput = input('text', { value: existing?.image_path ?? '', readOnly: true });
  pathInput.id = 'image_path';
  pathInput.name = 'image_path';
  pathInput.className = 'readonly';
  fields.set('image_path', { control: pathInput, err: el('p'), wrap });

  const row = el('div', null, 'ex-add');
  const picker = input('file');
  picker.accept = Object.keys(ALLOWED).join(',');
  const upBtn = el('button', 'Téléverser', 'btn btn-quiet');
  upBtn.type = 'button';
  const clearBtn = el('button', 'Retirer', 'btn btn-quiet');
  clearBtn.type = 'button';

  const status = el('p', null, 'note');
  const setStatus = (text, cls) => {
    status.textContent = text;
    status.className = cls ? `note ${cls}` : 'note';
  };

  // CREATE MODE: the file is chosen now and sent AFTER the event exists.
  //
  // The storage path is <organizer_id>/<event_id>/<filename>, so there is
  // genuinely nowhere to put the bytes until the database has assigned an id.
  // That was previously the end of the story and the form just said so —
  // which is a true explanation of an annoying answer. save() now does the
  // second step itself: create, upload, patch image_path. The person picks a
  // file and presses one button.
  //
  // The picker is the carrier; save() reads pendingFile off this field entry.
  if (!isEdit) {
    row.append(picker);
    wrap.append(pathInput, row, status);
    fields.get('image_path').pendingPicker = picker;
    picker.addEventListener('change', () => {
      const file = picker.files?.[0];
      if (!file) return setStatus('');
      const problems = checkImage(file);
      setStatus(problems.length ? problems.join(' ') : `${file.name} — envoyée à la création.`,
        problems.length ? 'bad-text' : 'good-text');
    });
    wrap.appendChild(el('p', 'JPEG, PNG, WebP ou AVIF, 5 Mo maximum.', 'hint'));
    return wrap;
  }

  row.append(picker, upBtn, clearBtn);

  upBtn.addEventListener('click', async () => {
    const file = picker.files?.[0];
    const problems = checkImage(file);
    if (problems.length) return setStatus(problems.join(' '), 'bad-text');

    upBtn.disabled = true;
    setStatus('Téléversement…');
    try {
      const target = storagePathFor(existing.organizer_id, existing.id, file.name);
      await uploadEventImage(target, file);
      pathInput.value = target;
      setStatus('Téléversée. Enregistrez pour l\'associer à l\'événement.', 'good-text');
    } catch (err) {
      if (err instanceof AuthExpired) return renderExpired();
      // A 403 here is the bucket policy, not the session: the first path
      // segment has to be an organizer you belong to.
      setStatus(`Refusé : ${err.message}`, 'bad-text');
    } finally {
      upBtn.disabled = false;
    }
  });

  clearBtn.addEventListener('click', () => {
    pathInput.value = '';
    setStatus('Chemin effacé. Le fichier reste dans Storage ; enregistrez pour '
      + 'retirer l\'affiche de la page.', 'good-text');
  });

  wrap.append(pathInput, row, status);
  wrap.appendChild(el('p', 'JPEG, PNG, WebP ou AVIF, 5 Mo maximum.', 'hint'));
  return wrap;
}

/**
 * How many rows the list asks for. Compared against the answer below, so the
 * cap is named once rather than written down twice and drifting.
 */
const EVENT_LIST_LIMIT = 100;

/**
 * A date for a LIST: "14 nov. 2026, 20:00".
 *
 * Shorter than queue.js's `when()`, which uses dateStyle 'full'. That reads
 * well on a review card you are deciding about; a hundred of them in a row is
 * a wall, and this list is navigation rather than reading.
 *
 * IN THE EVENT'S OWN ZONE, not Paris and not the reader's. queue.js hard-codes
 * Europe/Paris and is deliberately left that way: the same `when()` there also
 * formats created_at and updated_at, which are moments in the reader's day
 * rather than in an event's, so one zone cannot serve both. A stage in Buenos
 * Aires therefore reads correctly here and an hour out in the queue. Said out
 * loud so that it is known rather than discovered.
 *
 * The fallback is for a zone Postgres accepts and ICU does not -- the column is
 * validated against pg_timezone_names, which is not the browser's list. It
 * appends the raw value, because a silently wrong hour is worse than an odd
 * looking one.
 */
function listWhen(iso, tz) {
  if (!iso) return '—';
  const d = new Date(iso);
  const fmt = (zone) => new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: zone,
  }).format(d);
  try {
    return fmt(tz || 'Europe/Paris');
  } catch {
    return `${fmt('Europe/Paris')} (${tz})`;
  }
}

/**
 * Everything this account can open, so that "modifier" finally has a door.
 *
 * WHY THIS EXISTS. Until 2026-12-08 the only links to `/event/?id=<uuid>`
 * anywhere in the editor were three in queue.js, and the queue is admin-only
 * -- hidden by admin-only.js and refused by the page itself. So the edit form
 * was reachable by the maintainer and by nobody else, while the database had
 * granted every member both halves of the capability since 20260828190100:
 *
 *     events_member_select  using (is_member(organizer_id))
 *     events_member_update  using / with check (is_member(organizer_id))
 *
 * The permission was there. The route was not. An organizer who created an
 * event could not find it again without typing its uuid into the address bar,
 * and editor/public/aide/ has been telling them to « ouvrez l'événement » since
 * October -- three times, in three sections -- without ever being able to say
 * from where. A guide promising a control that was never built is the same
 * drift this repo keeps paying for, running in the other direction.
 *
 * NOT HIDDEN FROM THE ADMIN, even though the queue lists the same rows under
 * « Tous les événements ». A page that behaves differently for the maintainer is
 * a page whose organizer-facing half he never actually sees, which is the
 * failure pending.js was written to end. Duplication is the cheaper mistake.
 *
 * ABOVE THE FORM. Somebody arriving to create scrolls past one line per event;
 * somebody arriving to edit would otherwise scroll past twenty-odd fields, and
 * editing is the half that had no door at all.
 *
 * THE SCOPING IS THE DATABASE'S. allEvents() asks for every event and RLS
 * answers with the ones this caller may see, so there is no organizer filter
 * here to get wrong -- and an admin correctly gets all of them.
 *
 * FILLED IN AFTER IT IS RETURNED, like datesSection(). The create form
 * must not wait on this round trip, and a list that fails to load must not take
 * the form down with it.
 */
function yourEventsSection() {
  const b = box('idle', 'Vos événements',
    'Pour modifier, annuler ou compléter un événement déjà saisi, publié ou non.');
  const status = el('p', 'Chargement…', 'note');
  b.appendChild(status);

  (async () => {
    let events;
    try {
      events = await allEvents(EVENT_LIST_LIMIT);
    } catch (err) {
      if (err instanceof AuthExpired) return renderExpired();
      // A FAILED QUESTION IS NOT AN EMPTY ANSWER. Printing "aucun
      // événement" here would be a confident lie about somebody's own work,
      // and it is the one thing this list must never say by accident.
      status.textContent = `La liste n'a pas pu être chargée : ${err.message}`;
      status.className = 'note bad-text';
      return;
    }

    if (!events.length) {
      status.textContent = 'Aucun événement pour l\'instant. La requête a bien '
        + 'abouti et n\'a renvoyé aucune ligne : ce n\'est pas une erreur.';
      return;
    }

    b.querySelector('h2').textContent = `Vos événements (${events.length})`;

    const ul = el('ul', null, 'my-events');
    for (const ev of events) {
      const li = el('li');

      // The state first, because it is the question an organizer opens this
      // list with: is the thing I saved actually on the site yet?
      const tags = el('span', null, 'tags');
      tags.appendChild(el('span', STATUS_LABELS[ev.status] ?? ev.status,
                          `tag tag-${ev.status}`));
      if (ev.needs_review) tags.appendChild(el('span', 'à revoir', 'tag tag-flag'));
      li.appendChild(tags);

      // A SERIES SAYS "Récurrence", NOT ITS FIRST DATE, from 2026-12-11.
      //
      // `starts_at` on a recurring event is the day the series BEGAN. On a
      // weekly milonga running since September that is a date months in the
      // past, printed beside a live event, which reads as an error in the
      // row rather than as the start of a series. The date is not wrong; it
      // answers a question nobody asked here.
      //
      // The word only, not the rhythm. "Chaque semaine" would say more and
      // was not what was asked for; RECURRENCES above already holds those
      // labels if it is ever wanted, and the change is one expression.
      const summary = el('span', null, 'summary');
      const when = (ev.recurrence && ev.recurrence !== 'none')
        ? 'Récurrence'
        : listWhen(ev.starts_at, ev.timezone);
      summary.append(el('span', when, 'when'),
                     el('span', ` — ${ev.title}`));
      li.appendChild(summary);

      // NAMED LINKS, not a clickable title. editor/public/aide/ is written for
      // somebody following it literally -- « cliquez sur Modifier » -- and a
      // title that happens to be a link is a control the guide cannot name.
      const acts = el('span', null, 'acts');
      const edit = el('a', 'Modifier', 'linkish');
      edit.href = `/event/?id=${encodeURIComponent(ev.id)}`;
      // Same pair the queue offers, for the same reason: three dates that are
      // not a series are three events in this schema.
      const dup = el('a', 'Dupliquer', 'linkish');
      dup.href = `/event/?from=${encodeURIComponent(ev.id)}`;
      acts.append(edit, el('span', ' · '), dup);
      li.appendChild(acts);

      ul.appendChild(li);
    }
    status.remove();
    b.appendChild(ul);

    // At the cap this list is a window, not an inventory, and must not read as
    // one. allEvents()' own comment says the answer then is a search box.
    if (events.length >= EVENT_LIST_LIMIT) {
      b.appendChild(el('p',
        `Seuls les ${EVENT_LIST_LIMIT} événements les plus récents sont listés.`,
        'muted'));
    }
  })();

  return b;
}

async function boot() {
  if (!out()) return;
  if (!hasSession()) return renderSignedOut();
  out().replaceChildren(box('idle', 'Chargement…'));

  let session;
  try { session = await getSession(); } catch { return renderExpired(); }

  const params = new URLSearchParams(location.search);
  const id = params.get('id');
  // ?from=<uuid> — a COPY. Loads that event's fields into a create form.
  //
  // Three dates that are not a series (13, 14 and 15 November) are three
  // events in this schema: `recurrence` describes a rhythm, and there is no
  // "extra dates" column. Rather than invent one, duplication makes the
  // second and third cheap — change the day and press create.
  const copyOf = !id ? params.get('from') : null;

  try {
    const [memberships, existing, template] = await Promise.all([
      myOrganizers(),
      id ? getEvent(id) : Promise.resolve(null),
      copyOf ? getEvent(copyOf) : Promise.resolve(null),
    ]);

    const organizers = memberships
      .map((m) => m.organizers)
      .filter(Boolean)
      .sort((a, b) => a.name.localeCompare(b.name));

    if (!organizers.length) {
      // Signed in and a member of nothing. Say exactly that: it is a
      // membership problem, and signing in again cannot fix it.
      const claims = claimsOf(session.access_token);
      // ...unless this is somebody being onboarded, for whom the same state
      // means "the admin has not finished yet" rather than "is_member()
      // answered false". The technical box stays for the admin, who is the
      // only person it was ever written for. See pending.js.
      if (await isPending()) {
        return out().replaceChildren(pendingBox(claims.email));
      }
      const b = box('bad', 'Vous n\'êtes membre d\'aucun organisateur.',
        'Créer un événement exige is_member(organizer_id), et être administrateur ' +
        'ne remplace pas cela : il n\'existe pas de politique d\'insertion pour l\'admin.');
      const dl = el('dl');
      dl.append(el('dt', 'connecté en tant que'), el('dd', claims.email ?? '—'));
      b.appendChild(dl);
      return out().replaceChildren(b);
    }

    if (copyOf && !template) {
      return out().replaceChildren(box('bad', 'Cet événement ne vous est pas visible.',
        'Impossible de le copier.'));
    }

    if (id && !existing) {
      return out().replaceChildren(box('bad', 'Cet événement ne vous est pas visible.',
        'Soit il n\'existe pas, soit le RLS le masque — la base donne délibérément ' +
        'la même réponse aux deux, pour que cette page ne serve pas à deviner ' +
        'quels événements existent.'));
    }

    // What the COPY does not carry, and why each one:
    //   id, slug     derived; a copy is a new event with its own permalink
    //   image_path   points at the SOURCE event's storage folder. Copying it
    //                would leave two rows sharing one object, and deleting
    //                either event's flyer would break the other.
    //   cancelled_*  a copy of a cancelled event is not itself cancelled
    const prefill = template
      ? { ...template, id: undefined, slug: undefined, image_path: null,
          cancelled_at: null, cancellation_note: null }
      : existing;

    const wrap = box('idle',
      existing ? 'Modifier l\'événement' : (template ? 'Copie d\'un événement' : 'Nouvel événement'),
      existing
        ? 'Modifier un événement publié le laisse en ligne et le place dans la file d\'attente.'
        : (template
          ? `Copié depuis « ${template.title} ». Changez la date, puis créez.`
          : 'Créé en attente. C\'est la file d\'attente qui le publie.'));

    const form = buildForm(organizers, prefill, Boolean(existing));
    const status = el('p', null, 'note');
    const submit = el('button', existing ? 'Enregistrer' : 'Créer l\'événement', 'btn');
    submit.type = 'submit';
    const actions = el('div', null, 'actions');
    actions.appendChild(submit);
    if (existing) {
      const dup = el('a', 'Dupliquer', 'btn btn-quiet');
      dup.href = `/event/?from=${encodeURIComponent(existing.id)}`;
      actions.appendChild(dup);
    }
    form.append(actions, status);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      // `existing`, never `prefill`: a copy has to INSERT. Passing the
      // template here would have updated the event being copied from.
      save(existing, status, submit);
    });

    wrap.appendChild(form);

    const frag = document.createDocumentFragment();
    // Only on the bare create page. In edit mode the event you came for is
    // already on screen, and a copy is a create form with a subject -- a list
    // in either case would be offering a door you have just walked through.
    if (!existing && !template) frag.appendChild(yourEventsSection());
    frag.appendChild(wrap);
    // Only when the event exists: an exception is keyed by its id.
    if (existing) frag.appendChild(datesSection(existing));
    // Last on the page, deliberately: the one irreversible thing here should be
    // the thing you have to scroll past everything else to reach.
    if (existing) frag.appendChild(deleteSection(existing));
    out().replaceChildren(frag);
  } catch (err) {
    if (err instanceof AuthExpired) return renderExpired();
    const b = box('bad', 'Le formulaire n\'a pas pu être chargé.', String(err.message));
    out().replaceChildren(b);
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
