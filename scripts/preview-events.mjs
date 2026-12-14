/**
 * A realistic agenda to design against, without touching the real one.
 *
 *     node scripts/preview-events.mjs          # fake events on
 *     node scripts/preview-events.mjs --off    # back to the real agenda
 *
 * WHY THIS EXISTS. The live database has never held enough events to judge the
 * listing by: two for most of its life, and ZERO since 2026-10-15, when the
 * agenda was emptied at the end of the organizer walkthrough. A row, a range, a
 * section, a filter and a type scale all behave differently at sixteen rows
 * than at one. Twice this fixture was written by hand into gitignored scratch
 * and deleted afterwards, and the second time it immediately exposed a defect
 * nobody had named: a three-day festival filling three byte-identical rows.
 * That is worth keeping rather than retyping.
 *
 * IT BORROWS NO EVENT, as of 2026-10-17. Until then the base row every fake
 * event was spread from was `real.events[0]`, and the script threw without
 * one -- so emptying the agenda broke the only tool for designing an agenda,
 * on the day the site had the least content to look at. The base row is
 * written down below. Only the ORGANIZERS are still borrowed, because their
 * names, slugs and handles are worth having real; they are topped up with
 * stand-ins when the snapshot holds fewer than the three this fixture names.
 *
 * NOTHING HERE CAN REACH PRODUCTION, and that is structural rather than
 * careful:
 *
 *   1. it writes data/snapshot.preview.json and never data/snapshot.json --
 *      asserted below, with the real file's md5 compared before and after;
 *   2. every snapshot file and the pointer are gitignored, so none of it can
 *      be committed, let alone deployed;
 *   3. Cloudflare's build command is `npm run build`, which runs
 *      fetch-content.mjs against Supabase and REWRITES the pointer. A deploy
 *      reads real content even if a preview pointer somehow reached it.
 *
 * Running `npm run build` locally also resets the pointer, for the same
 * reason. Only `npm run build:snapshot` reads what this writes.
 *
 * THE DATES ARE RELATIVE TO TODAY, deliberately. The throwaway versions hard
 * coded October dates and would have quietly become an archive fixture a month
 * later -- a fixture that silently stops testing the thing it was built for is
 * worse than no fixture.
 *
 * WHAT IT DELIBERATELY COVERS, because each one renders differently:
 *   every format and two combinations · all four recurrences · a multi-day
 *   event (one row, a date range) · a cancelled DATE and a moved one · an
 *   event cancelled OUTRIGHT, which is a different state and a different
 *   banner · free, full-price, member-price and a price note · a signup link
 *   (the CTA) · named teachers · an event that crosses midnight · one with no
 *   duration at all · rich prose · several payment methods, one, and none at
 *   all · a past event, so /archives/ is not empty.
 *
 * FLYERS ARE COVERED, as of 2026-10-12, because the card grid is built around
 * them and a grid of empty boxes cannot be judged. `events.image_file` names a
 * file that fetch-content downloads into src/assets/events/, so this writes
 * placeholder JPEGs there -- `preview-*.jpg`, deliberately drab so nobody
 * mistakes a screenshot for finished work -- and removes them again on --off.
 * That directory is gitignored (.gitignore:40), like everything else here.
 *
 * They are PLACEHOLDERS, not photographs. They prove the layout, the crop and
 * the srcset; they say nothing about how a real flyer -- usually portrait,
 * usually dense with type -- survives a square crop. That still needs a real
 * upload.
 */
import { readFileSync, writeFileSync, existsSync, unlinkSync, readdirSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { zonedToInstant } from '../src/lib/zone.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DATA = path.join(ROOT, 'data');
const REAL = path.join(DATA, 'snapshot.json');
const FAKE = path.join(DATA, 'snapshot.preview.json');
const POINTER = path.join(DATA, '.snapshot-current');
const ASSETS = path.join(ROOT, 'src', 'assets', 'events');
const TZ = 'Europe/Paris';

const md5 = (f) => (existsSync(f) ? createHash('md5').update(readFileSync(f)).digest('hex') : null);
const realBefore = md5(REAL);

/** Only ever the files this script wrote. A real flyer downloaded by
 *  fetch-content must survive `--off`. */
const dropPlaceholders = () => {
  if (!existsSync(ASSETS)) return 0;
  const gone = readdirSync(ASSETS).filter((f) => f.startsWith('preview-'));
  for (const f of gone) unlinkSync(path.join(ASSETS, f));
  return gone.length;
};

if (process.argv.includes('--off')) {
  writeFileSync(POINTER, 'snapshot.json\n');
  if (existsSync(FAKE)) unlinkSync(FAKE);
  const n = dropPlaceholders();
  if (n) console.log(`  removed ${n} placeholder image(s) from src/assets/events/`);
  if (md5(REAL) !== realBefore) throw new Error('the real snapshot changed — it must not');
  console.log('preview OFF — the pointer is back on snapshot.json');
  console.log(`  real snapshot untouched (md5 ${realBefore?.slice(0, 12)}…)`);
  console.log('  run: npm run build:snapshot');
  process.exit(0);
}

if (!existsSync(REAL)) {
  throw new Error('data/snapshot.json is missing — run `npm run build` once to fetch it');
}
const real = JSON.parse(readFileSync(REAL, 'utf8'));

/* Organizer rows are borrowed from the real snapshot rather than invented, so
   the names, slugs and social handles on the page are the real ones -- which
   is also the only way `socialLinks()` renders here what it renders live. It
   is read-only: nothing is written back.

   THREE ARE NAMED BELOW and the snapshot is not guaranteed to hold three. It
   held exactly three on 2026-10-17, so org[2] worked by accident: deleting one
   organizer would have given every event naming it `organizer_id: undefined`,
   which fails in src/content.config.ts with an error about the SCHEMA rather
   than about this fixture. So the list is topped up, and the stand-ins go into
   the snapshot this writes -- an organizer_id absent from `organizers` renders
   an event whose organizer silently does not exist. */
const standIn = (n) => ({
  id: `0f000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  name: `Organisateur ${n} (fictif)`, slug: `organisateur-fictif-${n}`,
  website: null, instagram: null, facebook: null, tiktok: null,
  created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  contact_email: null, contact_phone: null,
});
const ORGANIZERS = [...(real.organizers ?? [])];
while (ORGANIZERS.length < 3) ORGANIZERS.push(standIn(ORGANIZERS.length + 1));
const org = ORGANIZERS.map((o) => o.id);
const borrowed = real.organizers?.length ?? 0;

/** A Paris wall-clock time, `d` days from today, as a real instant. */
const at = (days, hour, minute = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return zonedToInstant(
    { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour, minute },
    TZ,
  ).toISOString();
};
/** The local date `d` days from today, as YYYY-MM-DD, for extra_dates. */
const day = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/* EVERY COLUMN events_public returns, with the value a plain one-off event
   carries. Written down rather than borrowed, so that a column ADDED to the
   view shows up here as a key nobody filled in -- a borrowed row answered for
   those columns with whatever production's first event happened to hold, which
   is a value nobody chose and, since 2026-10-15, no value at all.

   slug, title and starts_at are deliberately null: every row in EVENTS sets
   all three, and a row that forgot one should fail loudly in the schema
   instead of inheriting somebody else's date. */
const NOW = new Date().toISOString();
const TEMPLATE = {
  id: null, slug: null, title: null, starts_at: null,
  // `tdjs` is '[]' here on purpose and filled on only four events below:
  // the empty case is the common one -- a cours or a stage has no tDJ --
  // and a fixture where every row carries one would design the agenda
  // against a state production will rarely be in.
  legacy_slugs: [], formats: [], extra_dates: [], teachers: [], tdjs: [], payment_methods: [],
  duration_minutes: 180, timezone: TZ, recurrence: 'none', recurrence_end: null,
  location_name: null, location_address: null, location_postal_code: null, city: 'Nice',
  organizer_id: null, price_full: null, price_member: null, price_note: null,
  signup_url: null, image_path: null, image_file: null, body: '',
  cancelled_at: null, cancellation_note: null, created_at: NOW, updated_at: NOW,
};

const ev = (o) => ({ ...TEMPLATE, id: randomUUID(), organizer_id: org[0], ...o });

const BODY = [
  'Deux jours avec **Mauro Caiazza** et **Sol Cerquides**, dans la grande salle.',
  '',
  '## Le programme',
  '',
  'Samedi est consacré à la marche et à l’axe partagé ; dimanche aux enrosques.',
  'Chaque journée se termine par une practica ouverte, incluse dans le tarif.',
  '',
  '- 14h00 — accueil et échauffement',
  '- 14h30 — premier atelier',
  '- 17h00 — practica',
  '',
  '> Niveau intermédiaire : il faut être à l’aise avec la marche en ligne.',
  '',
  'Les places sont limitées à douze couples.',
].join('\n');

/* PAYMENT METHODS are set on three events only, and the silence elsewhere is
   the third case: an empty array means the organizer did not say, and
   paymentSummary() renders nothing rather than claiming cash. Until 2026-10-17
   every event here inherited the borrowed row's methods, so all seventeen said
   the same thing and that branch was never rendered by this fixture. */
const EVENTS = [
  // --- one-offs, the "news" half of the agenda ---
  ev({ slug: `${day(5)}-stage-mauro-et-sol`, title: 'Stage intensif avec Mauro et Sol',
       starts_at: at(5, 14), formats: ['stage'], city: 'Nice', location_name: 'Studio Montmartre',
       location_address: '12 rue Gubernatis', price_full: 120, price_member: 95,
       price_note: 'tarif étudiant sur présentation de la carte',
       teachers: ['Mauro Caiazza', 'Sol Cerquides'], extra_dates: [day(6)],
       payment_methods: ['especes', 'cb', 'cheque'],   // three, the longest line
       signup_url: 'https://example.org/inscription', body: BODY, organizer_id: org[1] }),
  // Was 'Bal bachata & kizomba' until 2026-12-08, when the agenda became TANGO
  // ONLY. RETITLED, not deleted: what this row is here for is a `soiree` on its
  // own, in a city that is not Nice, at a price with no member rate -- and none
  // of that depends on the dance. A tango evening that is not a milonga is
  // exactly the thin-but-real case `soiree` now covers, so the fixture should
  // show one.
  ev({ slug: `${day(6)}-soiree-portes-ouvertes`, title: 'Soirée portes ouvertes',
       starts_at: at(6, 21), formats: ['soiree'], city: 'Antibes',
       location_name: 'Salle des Associations', price_full: 12, organizer_id: org[2] }),
  // The slug said `demonstration` until 2026-10-17, left over from when this
  // row was a `demo` -- a format dropped from the CHECK on 2026-10-13. The
  // placeholder selector below keys on `encuentro`, so it silently matched
  // nothing and this card was judged without the flyer it was meant to carry:
  // three placeholders where the comment promised four.
  ev({ slug: `${day(9)}-encuentro-theatre-de-verdure`,
       title: 'Encuentro de la Baie des Anges', starts_at: at(9, 19),
       formats: ['encuentro'], city: 'Nice', location_name: 'Théâtre de Verdure',
       price_full: 0, duration_minutes: 60 }),
  // SPECTACLE, CONCERT and MARATHON. The first two became legal on
  // 2026-12-03 (20261203120000); `marathon` had been legal since 2026-10-13
  // and nothing here carried it, so this fixture covered SEVEN of the eight
  // formats while AGENTS.md said it covered every one. Measured, not recalled.
  //
  // The pair is the row worth looking at: a show at 20:00 and dancing after is
  // `Spectacle · Milonga`, and format.js puts it in that order whichever way
  // the boxes were ticked. `Milonga · Spectacle` would read as a demonstration
  // during a milonga, which is not a format and is not what this is.
  ev({ slug: `${day(11)}-spectacle-tango-y-nada-mas`,
       title: 'Tango y nada más — spectacle puis milonga', starts_at: at(11, 20),
       formats: ['spectacle', 'milonga'], city: 'Nice',
       tdjs: ['Marco Lenzi'],
       location_name: 'Théâtre Francis Gag', location_address: '4 rue Saint-Joseph',
       price_full: 28, price_member: 22, duration_minutes: 300,
       payment_methods: ['cb'], signup_url: 'https://example.org/spectacle',
       organizer_id: org[1] }),      // also crosses midnight
  ev({ slug: `${day(15)}-concert-orquesta-tipica`,
       title: 'Concert de l’Orquesta Típica Nizza', starts_at: at(15, 19, 30),
       formats: ['concert'], city: 'Nice', location_name: 'Conservatoire',
       price_full: 18, duration_minutes: 90, organizer_id: org[2] }),
  ev({ slug: `${day(22)}-marathon-de-la-riviera`, title: 'Marathon de la Riviera',
       starts_at: at(22, 18), formats: ['marathon'], city: 'Antibes',
       location_name: 'Espace du Fort Carré', price_full: 75,
       extra_dates: [day(23), day(24)], payment_methods: ['virement'],
       organizer_id: org[1] }),
  ev({ slug: `${day(13)}-nuit-de-la-milonga`, title: 'La Nuit de la Milonga',
       starts_at: at(13, 22), formats: ['milonga', 'soiree'], city: 'Nice',
       tdjs: ['Paola Ruiz', 'Marco Lenzi'],
       location_name: 'Hôtel Westminster', price_full: 20, duration_minutes: 300,
       organizer_id: org[2] }),       // crosses midnight: "(le lendemain)"
  // Was 'Stage de danse corse', retitled 2026-12-08 for the same reason. This
  // is the ONLY row in the fixture with `duration_minutes: null`, which is the
  // sanctioned shape for a schedule that one column cannot describe -- the page
  // then prints a start and publishes no endDate at all. Deleting the row to
  // get rid of the dance style would have taken that case with it.
  ev({ slug: `${day(18)}-stage-technique-et-musicalite`,
       title: 'Stage technique et musicalité', starts_at: at(18, 15),
       formats: ['stage'], city: 'Villefranche-sur-Mer',
       location_name: 'Citadelle', price_full: 25, duration_minutes: null,
       organizer_id: org[2] }),        // no duration: the page shows only a start
  ev({ slug: `${day(26)}-festival-tango-cote-d-azur`,
       title: 'Festival Tango Côte d’Azur — troisième édition', starts_at: at(26, 16),
       formats: ['festival', 'milonga'], city: 'Cannes', location_name: 'Palais des Festivals',
       price_full: 90, price_member: 70, extra_dates: [day(27), day(28)],
       payment_methods: ['cb', 'virement'],
       signup_url: 'https://example.org/festival', organizer_id: org[1] }),
  ev({ slug: `${day(40)}-milonga-des-lumieres`, title: 'Milonga des Lumières',
       starts_at: at(40, 20, 30), formats: ['milonga'], city: 'Menton',
       tdjs: ['DJ Nico'],
       location_name: 'Palais de l’Europe', price_full: 15, organizer_id: org[2] }),

  // --- regulars, the "furniture" half ---
  // WAS formats: ['cours'] until 2026-12-10, when events_cours_not_alone made
  // that illegal -- a class is part of an event and never the event itself. The
  // fixture must not render a state the database refuses, or it becomes a tool
  // for designing against something that cannot happen.
  //
  // The TITLE moved with it, and that is the point rather than tidiness. The
  // badge now reads "Cours · Soirée", so a title still saying only "Cours
  // débutants du lundi" would be the fixture committing the exact mislabelling
  // 20261210120000's header says this rule risks -- and the agenda would be
  // designed against it.
  // TEACHERS AND A tDJ ON THE SAME EVENT, 2026-12-12, and this is the only
  // row in the fixture that carries both. The event page labels each --
  // "Professeur(s) :" in the details list, "tDJ(s) :" under the description
  // -- in the same soft grey, and before this row there was no page on which
  // the two could be looked at together. A class that opens an evening is
  // also exactly where both are true in real life, so the coverage costs
  // nothing: this row was already a Cours + Soirée with no teacher, which
  // under-described its own formats.
  ev({ slug: `${day(1)}-cours-debutants`, title: 'Cours débutants puis soirée',
       starts_at: at(1, 19, 30), formats: ['cours', 'soiree'], city: 'Nice',
       recurrence: 'weekly', teachers: ['Elena Vidal'], tdjs: ['DJ Nico'],
       recurrence_end: day(240), location_name: 'MJC Magnan', price_full: 15,
       duration_minutes: 90 }),
  ev({ slug: `${day(2)}-practica-du-mardi`, title: 'Practica du mardi',
       starts_at: at(2, 20, 30), formats: ['practica'], city: 'Nice', recurrence: 'weekly',
       recurrence_end: day(240), location_name: 'Le Hangar', price_full: 8 }),
  ev({ slug: `${day(3)}-cours-puis-practica`, title: 'Cours intermédiaire puis practica',
       starts_at: at(3, 20), formats: ['cours', 'practica'], city: 'Nice', recurrence: 'weekly',
       recurrence_end: day(240), location_name: 'Studio Montmartre', price_full: 18,
       price_member: 12, organizer_id: org[1] }),
  ev({ slug: `${day(4)}-milonga-casita`,
       title: 'MILONGA précédée d’une Pràctica "Jeudi c’est permis !" à la Casita',
       starts_at: at(4, 20), formats: ['milonga', 'practica'], city: 'Nice',
       // INSIDE the seven-day window, deliberately: the other four tDJs are
       // all further out, so without this one the fixture exercised the card
       // rendering and never the row rendering -- which is the one the change
       // was asked for.
       tdjs: ['Paola Ruiz'],
       recurrence: 'weekly', recurrence_end: day(240),
       location_name: 'La Casita del Tango', price_full: 10,
       payment_methods: ['especes'], organizer_id: org[2] }),   // one, no comma
  ev({ slug: `${day(8)}-bicilonga`, title: 'Bicilonga — la milonga à vélo',
       starts_at: at(8, 18), formats: ['milonga'], city: 'Nice', recurrence: 'biweekly',
       recurrence_end: day(200), location_name: 'Promenade du Paillon', price_full: 0 }),
  ev({ slug: `${day(11)}-milonga-du-premier-samedi`, title: 'Milonga du premier samedi',
       starts_at: at(11, 20, 30), formats: ['milonga'], city: 'Cannes', recurrence: 'monthly',
       tdjs: ['Paola Ruiz'],
       recurrence_end: day(240), location_name: 'Villa Domergue', price_full: 14,
       organizer_id: org[1] }),

  // An event cancelled OUTRIGHT, not one cancelled date. Different state,
  // different banner, and it was invisible until this row existed.
  ev({ slug: `${day(21)}-milonga-annulee`, title: 'Milonga de la Toussaint',
       starts_at: at(21, 21), formats: ['milonga'], city: 'Nice',
       location_name: 'La Casita del Tango', price_full: 12,
       cancelled_at: new Date().toISOString(),
       cancellation_note: 'la salle a été réquisitionnée, nous cherchons un autre lieu',
       organizer_id: org[2] }),

  // NO venue name, which is the case the third column falls back for. Every
  // other row here names a place, so until this existed the fallback could not
  // be seen -- and a fallback nobody has looked at is a guess.
  ev({ slug: `${day(2)}-bal-sans-nom`, title: 'Bal du mardi, sous les arcades',
       starts_at: at(2, 19), formats: ['soiree'], city: 'Nice',
       location_name: null, location_address: '7 place Garibaldi',
       location_postal_code: '06300', price_full: 0, organizer_id: org[1] }),

  // NEITHER a venue name NOR a street: the lieu is not settled yet, which is a
  // real state for an event announced before the room is booked. These are the
  // only two entries that render the address as plain text rather than a link
  // to Google Maps -- mapsUrl() refuses to build a query from `city` alone,
  // because city defaults to 'Nice' and the answer would be the middle of
  // town. Until they existed that branch could not be looked at.
  //
  // THERE ARE TWO BECAUSE THE TWO SECTIONS RENDER IT DIFFERENTLY, and one of
  // them would otherwise be invisible: a ROW builds the venue from .venue
  // spans inside a wrapper that carries the flex layout (.map-off when there
  // is no link), a CARD prints one line of plain text. One fixture event can
  // only ever be in one of the two sections.
  ev({ slug: `${day(3)}-practica-lieu-a-confirmer`,
       title: 'Practica surprise — lieu à confirmer', starts_at: at(3, 19),
       formats: ['practica'], city: 'Nice', location_name: null,
       location_address: null, price_full: 0, organizer_id: org[0] }),
  ev({ slug: `${day(15)}-milonga-lieu-a-confirmer`,
       title: 'Milonga de printemps — lieu à confirmer', starts_at: at(15, 21),
       formats: ['milonga'], city: 'Nice', location_name: null,
       location_address: null, price_full: 12, organizer_id: org[1] }),

  // A series that has been running for MONTHS, not one starting next week.
  // Every other recurrence here begins in the future because the dates are
  // relative to today, so until this row existed the fixture could not tell a
  // new series from an established one -- and "show a regular only when it is
  // new" is a rule about exactly that difference.
  ev({ slug: `${day(-79)}-milonga-de-la-vieille-ville`,
       title: 'Milonga de la Vieille Ville', starts_at: at(-79, 21),
       formats: ['milonga'], city: 'Nice', recurrence: 'monthly',
       recurrence_end: day(240), location_name: 'Palais Lascaris',
       price_full: 12, organizer_id: org[1] }),

  // --- the past, so /archives/ is not empty ---
  ev({ slug: `${day(-30)}-milonga-aux-amarras`, title: 'MILONGA "El Gato Tanguero" aux Amarras',
       starts_at: at(-30, 20, 30), formats: ['milonga'], city: 'Nice',
       location_name: 'Les Amarras', price_full: 10, organizer_id: org[0] }),
];

// Placeholder flyers for the cards that would carry one. Drab on purpose: a
// screenshot of this must not be mistakable for a finished page, and a bright
// invented image would flatter a layout that has never met a real poster.
// Portrait source, square crop -- which is what a real flyer will do.
mkdirSync(ASSETS, { recursive: true });
// Last run's placeholders go first. Every run invents new event ids, so the
// filename changes while the old file stays -- and fetch-content's prune is
// deliberately OFF under --from-snapshot, which is the only mode that reads
// this fixture. Seven files for four flyers was the state on 2026-10-17, five
// flyers from 2026-12-03 when the spectacle row joined, and THREE since
// 2026-12-13 -- and Astro optimised every one of them into dist/. This only
// ever removes `preview-*`, so a real flyer downloaded by fetch-content
// survives.
const stale = dropPlaceholders();
if (stale) console.log(`  removed ${stale} placeholder image(s) from the previous run`);
const TONES = ['#CFC8BE', '#C3BDB4', '#D6CFC5', '#BDB6AC'];
let toned = 0;
// THE FIRST THREE CARDS, and only those, since 2026-12-13.
//
// ONLY THE CARD GRID RENDERS A FLYER. index.astro reads `image_file` in the
// Evenements section and nowhere else -- the "7 prochains jours" rows and the
// "Aussi, regulierement" line have no image slot at all. So `stage-mauro` sat
// on this list for two months and its placeholder was written, optimised into
// dist/ and never once displayed: it is a day(5) event, and day(5) is a ROW.
// Four visible flyers out of five written, and nothing said so.
//
// Why these three: the cards are the events whose next date is past the
// seven-day window, in date order, so day(8), day(9) and day(11) are the
// first three of the grid. Change an offset above and THIS list is what has
// to be re-read -- the check is visual, in the card grid, not in this file.
//
// The rest of the grid stays bare ON PURPOSE. What a fixture is for is the
// half-filled case: a flyer beside a card that has none is the comparison
// being looked at, and a flyer on every card answers a question nobody asked.
for (const e of EVENTS) {
  if (!['bicilonga', 'encuentro', 'spectacle'].some((k) => e.slug.includes(k))) continue;
  // The name fetch-content would give it. That script derives image_file from
  // image_path by flattening, and SKIPS the download when the file is already
  // on disk -- so writing it under exactly that name makes the fixture satisfy
  // the real pipeline instead of going round it. Getting this wrong fails the
  // build loudly, which is how it was found.
  e.image_path = `preview/${e.id}/${e.slug}.jpg`;
  const file = e.image_path.replace(/[^a-zA-Z0-9._-]+/g, '-');
  const bg = TONES[toned % TONES.length];
  const fg = toned % 2 ? '#8E867B' : '#A29A8F';
  await sharp(Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200">
       <rect width="900" height="1200" fill="${bg}"/>
       <rect x="0" y="720" width="900" height="16" fill="${fg}"/>
       <circle cx="450" cy="430" r="190" fill="none" stroke="${fg}" stroke-width="16"/>
     </svg>`,
  )).jpeg({ quality: 80 }).toFile(path.join(ASSETS, file));
  e.image_file = file;
  toned += 1;
}

const find = (frag) => EVENTS.find((e) => e.slug.includes(frag)).id;
const EXCEPTIONS = [
  { event_id: find('milonga-casita'), occurrence_date: day(11), kind: 'cancelled',
    note: 'salle indisponible', moved_starts_at: null },
  { event_id: find('practica-du-mardi'), occurrence_date: day(16), kind: 'moved',
    note: 'décalée d’une heure', moved_starts_at: at(16, 21, 30) },
  // A DATE WITH ITS OWN tDJ, from 2026-12-14 -- the third kind of exception.
  // On the weekly Casita milonga, which already carries Paola Ruiz for the
  // series, so the fixture shows an OVERRIDE and not just a value appearing
  // from nowhere. It is the only way to see, in one screenshot, that the
  // collapsed series still says Paola while this one Thursday says Marco.
  { event_id: find('milonga-casita'), occurrence_date: day(18), kind: 'altered',
    note: null, moved_starts_at: null, tdjs: ['Marco Lenzi'] },
];

writeFileSync(FAKE, JSON.stringify({
  ...real,
  fetched_at: new Date().toISOString(),
  checksum: createHash('md5').update('preview-fixture').digest('hex'),
  counts: { events: EVENTS.length, organizers: ORGANIZERS.length,
            exceptions: EXCEPTIONS.length },
  events: EVENTS, organizers: ORGANIZERS, exceptions: EXCEPTIONS,
}, null, 2));
writeFileSync(POINTER, 'snapshot.preview.json\n');

if (md5(REAL) !== realBefore) throw new Error('the real snapshot changed — it must not');

console.log(`preview ON — ${EVENTS.length} events, ${EXCEPTIONS.length} exceptions, ${toned} placeholder flyer(s)`);
console.log(`  organizers: ${borrowed} real${
  ORGANIZERS.length > borrowed ? `, ${ORGANIZERS.length - borrowed} stand-in(s) — fill the real ones in` : ''}`);
console.log(`  real snapshot untouched (md5 ${realBefore.slice(0, 12)}…)`);
console.log('  run: npm run build:snapshot && npm run preview');
console.log('  off: node scripts/preview-events.mjs --off');
