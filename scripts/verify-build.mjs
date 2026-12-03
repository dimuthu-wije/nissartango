#!/usr/bin/env node
/**
 * Checks the BUILT OUTPUT, which is the only artefact that matters.
 *
 * The brief's hardest requirement -- "nothing in the public path may call
 * Supabase at runtime, including images" -- is not something you can verify by
 * reading source. You verify it by grepping dist/. So this runs after a build
 * and fails if anything reintroduces a runtime dependency.
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { currentSnapshotPath, projectRef } from '../src/lib/snapshot-path.mjs';

const DIST = path.resolve('dist');
let failures = 0;
const fail = (m) => { console.error(`  FAIL  ${m}`); failures++; };
const ok = (m) => console.log(`  ok    ${m}`);

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...await walk(p));
    else out.push(p);
  }
  return out;
}

const files = await walk(DIST).catch(() => []);
if (!files.length) { console.error('dist/ is empty — run the build first'); process.exit(1); }

// --- is this output even from the current build? ---------------------------
// Verifying a stale dist/ is worse than not verifying: it reports failures
// that were fixed, or passes that no longer hold. Two cheap guards.
const oldLayout = files.some((f) => {
  const r = path.relative(DIST, f);
  return r.startsWith('client' + path.sep) || r.startsWith('server' + path.sep);
});
if (oldLayout) {
  console.error(`dist/ contains client/ and server/ directories.

That is the Cloudflare ADAPTER's output layout, from a build made before
stage 3. Whatever is in there, it is not what this repo builds now.

    rm -rf dist && npm run build && npm run verify:build
`);
  process.exit(1);
}

const index = files.find((f) => path.relative(DIST, f) === 'index.html');
const snapshotPath = currentSnapshotPath();

/* COMBIEN D'ÉVÉNEMENTS LA BASE CONTIENT, lu une fois ici parce que deux
 * contrôles plus bas en dépendent.
 *
 * Ils garantissent qu'un agenda ne cesse pas silencieusement d'émettre ses
 * lignes -- une vraie panne, déjà vue -- mais ils ne distinguaient pas « cassé »
 * de « légitimement vide ». Le 2026-10-15 la production est passée à zéro
 * événement et la construction a échoué sur ces deux lignes, laissant le site
 * figé sur le déploiement précédent avec deux événements supprimés toujours
 * affichés. L'état vide est écrit, rendu et testé ; il n'était simplement pas
 * déployable.
 *
 * L'invariant juste n'est pas « il doit y avoir des lignes », c'est « s'il y a
 * des événements, il doit y avoir des lignes ». */
let snapshotEventCount = null;
try {
  snapshotEventCount = (JSON.parse(await readFile(snapshotPath, 'utf8')).events ?? []).length;
} catch { /* le contrôle de cohérence du snapshot, plus bas, s'en chargera */ }

// --- is this output from the project we are pointed at? --------------------
//
// ORDER MATTERS, AND THIS IS DELIBERATELY FIRST. The three guards here run
// identity -> recency -> currency:
//
//   this one   the artefact is from a DIFFERENT PROJECT, so nothing below
//              would be a statement about the build being verified
//   next one   the artefact is from the right project but TOO OLD to mean
//              anything
//   mtime      the artefact is right and recent but SUPERSEDED: content was
//              refreshed after it was built
//
// Each subsumes the one after it, so a more fundamental fault must not be
// reported with a narrower message. The ordering also makes each one testable
// on its own -- see the note on the age check below.
//
// WHY THIS EXISTS. The mtime guard asks only whether dist is OLDER than the
// snapshot. When both are stale it has nothing to compare and says nothing,
// which is the common local case and the one that happened on 2026-09-17: a
// shell quoting error meant fetch-content never ran, data/.snapshot-current
// still named an earlier project's file, and the run compared a stale dist
// against a stale snapshot, found them consistent, and printed
// "build output verified".
//
// BASELINE, captured on exactly that configuration before this check existed:
//
//   $ SUPABASE_URL=https://hjsekipqryfuwdkhxuks.supabase.co npm run verify:build
//     ok    build-info.json carries checksum 3642812f23d0dc2c9c33a8c0325126ff
//           from project eqcgeqzzuzcwrflwasjo
//   build output verified
//   exit=0
//
// Twelve ok and exit 0, with the disagreeing ref printed on the ok line.
//
// This is not a new measurement. Check 10 already reads project_ref out of
// build-info.json and announces it; this is a comparison between two facts the
// run already holds, which is why the message names both without looking
// anything up.
//
// SUPABASE_URL is the only thing here that describes THIS invocation rather
// than the last one. Unset (the local stack) makes projectRef null and skips
// the check; on Cloudflare the two always agree.
//
// TEST:
//     SUPABASE_URL=https://hjsekipqryfuwdkhxuks.supabase.co npm run verify:build
// against a dist built from production. Expect exit 1, NO ok lines at all, and
// both refs named. Twelve ok and exit 0 is the pre-change answer above.
const envRef = process.env.SUPABASE_URL ? projectRef(process.env.SUPABASE_URL) : null;
if (envRef) {
  const infoForRef = files.find((f) => path.relative(DIST, f) === 'build-info.json');
  let builtRef = null;
  if (infoForRef) {
    try { builtRef = JSON.parse(await readFile(infoForRef, 'utf8')).project_ref ?? null; }
    catch { /* check 10 reports a missing or malformed build-info.json */ }
  }
  if (builtRef && builtRef !== envRef) {
    console.error(`dist/ was built from project ${builtRef}, but SUPABASE_URL names ${envRef}.

These pages are not the output of the build you are verifying, so nothing
below would be a statement about it.

    npm run build && npm run verify:build
`);
    process.exit(1);
  }
}

// --- is this output recent enough to mean anything? ------------------------
//
// "Newer than" cannot express "recent". This site's output is a function of
// content AND the current date: the agenda lists upcoming dates, so a build
// from last week publishes past events as upcoming even when the content never
// changed. Staleness is wrong independently of difference, and no relative
// comparison can see it.
//
// 24 hours is read off the system rather than chosen: the 03:15 rebuild means
// any production build older than that has already been replaced.
//
// PLACED BEFORE THE MTIME GUARD ON PURPOSE. Backdating dist/index.html also
// makes it older than data/snapshot.json, so with the old ordering the mtime
// guard fired first and this check was never reached -- both exit 1, and only
// the message distinguishes them. A test that cannot tell you which check
// fired is the same family as a check that passes over no data. Running this
// first removes the confound instead of documenting it.
//
// TEST (BSD touch; -d is GNU and this machine is not):
//     touch -t "$(date -v-25H +%Y%m%d%H%M.%S)" dist/index.html
//     npm run verify:build; echo "exit=$?"
// Expect exit 1 and "built 25 hours ago". Then `touch dist/index.html` and
// re-run: this check and the one above both silent.
//
// HOW IT WAS TESTED, stated because it is weaker evidence than it looks: the
// failing case was produced by moving a timestamp, not by waiting a day. That
// demonstrates the comparison works. It says nothing about whether 24 hours is
// the right number.
const MAX_BUILD_AGE_MS = 24 * 60 * 60 * 1000;
if (index) {
  const ageMs = Date.now() - (await stat(index)).mtimeMs;
  if (ageMs > MAX_BUILD_AGE_MS) {
    console.error(`dist/index.html was built ${Math.round(ageMs / 3600000)} hours ago.

A verification of output this old is a statement about nothing.

    npm run build && npm run verify:build
`);
    process.exit(1);
  }
}

try {
  const [built, fetched] = await Promise.all([stat(index), stat(snapshotPath)]);
  if (built.mtimeMs < fetched.mtimeMs) {
    console.error(`dist/index.html is older than data/snapshot.json.

The content was refreshed after this build, so these pages do not reflect it.

    npm run build && npm run verify:build
`);
    process.exit(1);
  }
} catch {
  // no snapshot yet, or no index.html: the checks below will say so.
}

const html = files.filter((f) => f.endsWith('.html'));
const rel = (f) => path.relative(DIST, f);

console.log(`\nverifying ${files.length} files in dist/ (${html.length} pages)\n`);

// 1. No Supabase anywhere in the output, including image srcs.
let leaks = [];
for (const f of files) {
  if (/\.(png|jpe?g|webp|avif|ico|woff2?)$/.test(f)) continue;
  const text = await readFile(f, 'utf8');
  for (const needle of ['supabase.co', 'supabase.in', '/rest/v1/', '/storage/v1/']) {
    if (text.includes(needle)) leaks.push(`${rel(f)} contains "${needle}"`);
  }
}
leaks.length ? leaks.forEach(fail) : ok('no supabase.co / rest / storage references in dist/');

// 2. No API key of any shape in the output. The publishable one is public by
//    design and STILL has no business being shipped: nothing in the built site
//    is allowed to call the API. A secret key is a different order of problem,
//    so it is named separately.
const KEY_SHAPES = [
  [/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, 'a JWT'],
  [/sb_publishable_[A-Za-z0-9_-]{10,}/, 'a publishable key'],
  [/sb_secret_[A-Za-z0-9_-]{6,}/, 'a SECRET key'],
  [/service_role/, 'the words "service_role"'],
];
let keys = [];
for (const f of files.filter((f) => /\.(html|js|json|xml|txt|css|svg)$/.test(f))) {
  const text = await readFile(f, 'utf8');
  for (const [re, what] of KEY_SHAPES) if (re.test(text)) keys.push(`${rel(f)} contains ${what}`);
}
keys.length ? keys.forEach(fail) : ok('no API keys of any shape in dist/');

// 3. Zero client JavaScript by default.
const scripts = files.filter((f) => f.endsWith('.js') || f.endsWith('.mjs'));
scripts.length
  ? fail(`${scripts.length} JS file(s) shipped: ${scripts.map(rel).join(', ')}`)
  : ok('no client-side JavaScript');

for (const f of html) {
  const text = await readFile(f, 'utf8');
  const tags = [...text.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
  const bad = tags.filter((t) => !t.includes('application/ld+json'));
  if (bad.length) fail(`${rel(f)} has a <script> tag: ${bad[0]}`);
}

// 4. Canonical on every page.
for (const f of html) {
  const text = await readFile(f, 'utf8');
  if (!/<link rel="canonical" href="https:\/\/[^"]+"/.test(text)) {
    fail(`${rel(f)} has no canonical URL`);
  }
}
ok('every page has a canonical URL');

// 4b. A social preview card on every page, absolute, and the file really there.
//
//     Until 2026-10-03 NOT ONE page had an og:image. Layout.astro accepted the
//     prop and nothing ever passed it, so every link shared to WhatsApp or
//     Facebook rendered as a bare line of text -- for an agenda whose events
//     circulate by message, most of how anyone would arrive.
//
//     The existence check is the half that catches the likelier mistake. A tag
//     pointing at a path that does not exist looks correct in the HTML and
//     produces exactly the blank card it was added to prevent, and no crawler
//     will tell you.
for (const f of html) {
  const text = await readFile(f, 'utf8');
  const m = text.match(/<meta property="og:image" content="([^"]+)"/);
  if (!m) { fail(`${rel(f)} has no og:image`); continue; }

  const url = m[1];
  if (!url.startsWith('https://')) {
    fail(`${rel(f)} has a relative og:image (${url}); crawlers ignore those`);
    continue;
  }
  const asset = path.join(DIST, new URL(url).pathname);
  if (!existsSync(asset)) fail(`${rel(f)} points og:image at ${url}, which is not in dist/`);
}
ok(`every page has an og:image, and the file exists`);

// 5. Event pages carry valid schema.org Event JSON-LD with a real offset.
//
//    A recurring series emits one Event per visible date inside an @graph, so
//    every node is checked, not just the first. That is the point of the
//    change: a series whose 22 October is cancelled must SAY so, and a single
//    node covering the whole series cannot.
const eventPages = html.filter((f) => rel(f).startsWith('evenements' + path.sep));
if (!eventPages.length) {
  if (snapshotEventCount === 0) {
    ok('no event detail pages, and the database has no events — correct, not empty output');
  } else {
    fail(`no event detail pages were generated, but the database has ${snapshotEventCount ?? 'an unknown number of'} event(s)`);
  }
}

/** Every Event object in a page's JSON-LD, whether bare or inside an @graph. */
function ldEvents(data) {
  const list = Array.isArray(data) ? data : data['@graph'] ?? [data];
  return list.filter((n) => n && n['@type'] === 'Event');
}

let ldNodeCount = 0;
const ldUrls = [];          // fed to check 8
for (const f of eventPages) {
  const text = await readFile(f, 'utf8');
  const m = text.match(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) { fail(`${rel(f)} has no JSON-LD`); continue; }
  let data;
  try { data = JSON.parse(m[1]); } catch { fail(`${rel(f)} JSON-LD is not valid JSON`); continue; }

  const nodes = ldEvents(data);
  if (!nodes.length) { fail(`${rel(f)} JSON-LD contains no Event`); continue; }
  ldNodeCount += nodes.length;

  const seenIds = new Set();
  for (const n of nodes) {
    const where = `${rel(f)} [${n.startDate ?? '?'}]`;
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(n.startDate ?? '')) {
      fail(`${where} startDate lacks a UTC offset`);
    }
    if (n.location?.['@type'] !== 'Place') fail(`${where} location is not a Place`);
    if (n.location?.address?.['@type'] !== 'PostalAddress') fail(`${where} address is not a PostalAddress`);
    if (!/^https:\/\/schema\.org\/Event(Scheduled|Cancelled|Rescheduled|MovedOnline|Postponed)$/.test(n.eventStatus ?? '')) {
      fail(`${where} has no usable eventStatus: ${n.eventStatus}`);
    }
    // Cancelled and on sale at the same time is a contradiction aggregators act on.
    if (n.eventStatus === 'https://schema.org/EventCancelled' && n.offers) {
      fail(`${where} is EventCancelled but still carries offers`);
    }
    if (n.eventStatus === 'https://schema.org/EventRescheduled' && !n.previousStartDate) {
      fail(`${where} is EventRescheduled without previousStartDate`);
    }
    // Multiple nodes on one page must be distinguishable, or a consumer
    // collapses them into one and the extra dates are lost.
    if (nodes.length > 1) {
      if (!n['@id']) fail(`${where} is one of ${nodes.length} Events but has no @id`);
      else if (seenIds.has(n['@id'])) fail(`${where} repeats @id ${n['@id']}`);
      seenIds.add(n['@id']);
    }
    // A fragment @id has to land somewhere: the list item must carry the id.
    for (const u of [n['@id'], n.url]) {
      if (!u) continue;
      ldUrls.push([rel(f), u]);
      const hash = u.includes('#') ? u.slice(u.indexOf('#') + 1) : null;
      if (hash && !text.includes(`id="${hash}"`)) {
        fail(`${where} points at #${hash}, which is not an id on the page`);
      }
    }
    for (const o of n.offers ?? []) if (o.url) ldUrls.push([rel(f), o.url]);
  }
}
// Guarded, because line ~239 already FAILED about this same zero. Unguarded,
// a build with no events printed both `FAIL no event detail pages were
// generated` and `ok 0 event page(s), 0 Event node(s), ...` -- the second
// reading as a pass for the thing the first had just refused. fail() does not
// return, so suppressing the ok is the only way to stop the pair.
if (eventPages.length) {
  ok(`${eventPages.length} event page(s), ${ldNodeCount} Event node(s), offsets and statuses checked`);
}

// 6. Sitemap covers every event page.
//
// Comparing the raw directory name is not enough: `new URL()` percent-encodes
// non-ASCII, and sitemaps.org requires URL-escaped entries, so a legacy slug
// like ...-précédée-... appears as ...-pr%C3%A9c%C3%A9d%C3%A9e-... in the XML
// while the directory on disk keeps its accents. Both spellings are the same
// URL; accept either.
//
// (Only imported slugs look like this. public.slugify() folds accents, so
// anything created from now on is ASCII.)
const sitemapFile = files.find((f) => rel(f) === 'sitemap.xml');
if (!sitemapFile) fail('no sitemap.xml');
else {
  const xml = await readFile(sitemapFile, 'utf8');
  let missing = 0;
  for (const f of eventPages) {
    const slug = path.basename(path.dirname(rel(f)));
    const raw = `/evenements/${slug}`;
    const encoded = `/evenements/${encodeURIComponent(slug)}`;
    if (!xml.includes(raw) && !xml.includes(encoded)) {
      fail(`sitemap.xml is missing ${slug}`);
      missing++;
    }
  }
  // EVERY html page, not a hard-coded count.
  //
  // This compared `locs` against `eventPages.length + 1` -- events plus the
  // agenda -- and adding /archives/ on 2026-09-26 made a correct sitemap fail
  // it. A count that has to be edited whenever a page is added is a count that
  // will be edited to whatever silences it. Comparing SETS says which page is
  // missing instead of only that a number moved, and it needs no maintenance
  // when the next page appears.
  const expected = new Set(html.map((f) => {
    const dir = path.dirname(rel(f));
    return dir === '.' ? '/' : `/${dir.split(path.sep).join('/')}/`;
  }));
  const listed = new Set();
  for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    try { listed.add(decodeURIComponent(new URL(m[1]).pathname)); }
    catch { listed.add(m[1]); }
  }

  const absent = [...expected].filter((u) => !listed.has(u));
  const extra = [...listed].filter((u) => !expected.has(u));
  if (absent.length) {
    absent.forEach((u) => fail(`sitemap.xml does not list ${u}, which was built`));
  }
  if (extra.length) {
    extra.forEach((u) => fail(`sitemap.xml lists ${u}, which is not in dist/`));
  }
  if (!missing && !absent.length && !extra.length) {
    ok(`sitemap.xml lists all ${listed.size} built page(s)`);
  }
}

// 7. Every redirect destination must actually exist. A 301 into a 404 is
//    worse than no redirect: it launders a dead link into a live-looking one,
//    and search engines follow it before discovering the page is gone.
const redirectsFile = files.find((f) => rel(f) === '_redirects');
if (redirectsFile) {
  const lines = (await readFile(redirectsFile, 'utf8'))
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('/'));

  let bad = 0;
  for (const line of lines) {
    const [, dest] = line.split(/\s+/);
    if (!dest || !dest.startsWith('/')) continue;
    const target = decodeURIComponent(dest.replace(/\/$/, ''));
    const exists = target === ''
      || files.some((f) => rel(f) === path.join(target.slice(1), 'index.html')
                        || rel(f) === target.slice(1));
    if (!exists) { fail(`_redirects points at ${dest}, which is not in dist/`); bad++; }
  }
  if (!bad) ok(`${lines.length} redirect(s), all pointing at pages that exist`);
}

// 8. Every internal URL the site emits must be the form the server returns
//    200 for, with no redirect in between.
//
//    Cloudflare's asset router serves <slug>/index.html at /<slug>/ and 301s
//    the bare /<slug> to it. So an extension-less path without a trailing
//    slash is a redirect, and a canonical, a sitemap entry or a JSON-LD url in
//    that form declares one URL while the server answers on another. This
//    check resolves each emitted URL against dist/ the same way the router
//    would, and fails on anything that would not answer directly.
const distSet = new Set(files.map((f) => rel(f).split(path.sep).join('/')));

/** How the asset router would resolve a pathname; null if it would not, directly. */
function resolves(pathname) {
  let p = decodeURIComponent(pathname);
  if (p === '/') return distSet.has('index.html') ? 'index.html' : null;
  if (p.endsWith('/')) {
    const f = p.slice(1) + 'index.html';
    return distSet.has(f) ? f : null;
  }
  // No trailing slash: only a real file answers directly. An extension-less
  // path here is precisely the redirect case.
  const f = p.slice(1);
  return distSet.has(f) ? f : null;
}

const emitted = [];   // [source, url]
for (const f of html) {
  const text = await readFile(f, 'utf8');
  for (const m of text.matchAll(/<link rel="canonical" href="([^"]+)"/g)) emitted.push([rel(f), m[1]]);
  for (const m of text.matchAll(/<meta property="og:url" content="([^"]+)"/g)) emitted.push([rel(f), m[1]]);
  for (const m of text.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)) emitted.push([rel(f), m[1]]);
}
emitted.push(...ldUrls);

const sitemapText = sitemapFile ? await readFile(sitemapFile, 'utf8') : '';
for (const m of sitemapText.matchAll(/<loc>([^<]+)<\/loc>/g)) emitted.push(['sitemap.xml', m[1]]);

if (redirectsFile) {
  for (const line of (await readFile(redirectsFile, 'utf8')).split('\n')) {
    const t = line.trim();
    if (!t.startsWith('/')) continue;
    const dest = t.split(/\s+/)[1];
    if (dest) emitted.push(['_redirects', dest]);
  }
}

// The origin the site declares about itself. Anything on it is ours to serve;
// anything else is somebody else's problem and is skipped.
const origin = (() => {
  for (const [, u] of emitted) {
    const m = /^(https?:\/\/[^/]+)/.exec(u);
    if (m) return m[1];
  }
  return null;
})();

let redirecting = 0, checked = 0;
const reported = new Set();
for (const [source, raw] of emitted) {
  let pathname;
  if (raw.startsWith('/')) {
    if (raw.startsWith('//')) continue;
    pathname = raw;
  } else if (origin && raw.startsWith(origin + '/')) {
    pathname = raw.slice(origin.length);
  } else if (raw === origin) {
    pathname = '/';
  } else {
    continue;   // external, mailto:, #fragment-only, relative
  }
  pathname = pathname.split('#')[0].split('?')[0];
  if (pathname === '') pathname = '/';
  checked++;
  if (!resolves(pathname)) {
    const key = `${source} -> ${pathname}`;
    if (reported.has(key)) continue;
    reported.add(key);
    const wouldWork = resolves(pathname.endsWith('/') ? pathname : pathname + '/');
    fail(wouldWork
      ? `${source} emits ${pathname}, which 301s. Use ${pathname}/`
      : `${source} emits ${pathname}, which is not in dist/ at all`);
    redirecting++;
  }
}
if (!redirecting) ok(`${checked} internal URL(s) emitted, every one served directly`);

// 8c. Every FRAGMENT a link points at must exist in the page it resolves to.
//
//     Check 8 strips `#...` before resolving, deliberately -- a fragment is
//     not part of what the server routes on, so `/#evenements` is checked as
//     `/` and passes. That is correct as far as it goes, and it is also a
//     hole: src/data/nav.ts carried `/#evenements` while the home page had no
//     such id, because index.astro only emits that section when there is
//     something to put in it. With one event in the database the menu item
//     scrolled to the top of the page and nothing anywhere said so.
//
//     Measured on the LIVE site 2026-12-03, not in a fixture: the deployed
//     nav had the link and the deployed document had no matching id. The
//     fixture had sixteen rows and therefore always had the section, which is
//     why designing against it could never have surfaced this.
const byRel = new Map(files.map((f) => [rel(f).split(path.sep).join('/'), f]));
const bodyCache = new Map();
async function bodyOf(relPath) {
  if (!bodyCache.has(relPath)) {
    const abs = byRel.get(relPath);
    bodyCache.set(relPath, abs ? await readFile(abs, 'utf8') : '');
  }
  return bodyCache.get(relPath);
}

let dangling = 0, fragsChecked = 0;
const fragReported = new Set();
for (const [source, raw] of emitted) {
  const hash = raw.indexOf('#');
  if (hash < 0) continue;
  const frag = decodeURIComponent(raw.slice(hash + 1));
  if (!frag) continue;              // href="/#" is a link to the top, not to an id

  // Which document should hold the id.
  let targetRel = null;
  if (hash === 0) {
    targetRel = source;             // same-page fragment
  } else {
    const before = raw.slice(0, hash);
    let pathname = null;
    if (before.startsWith('/') && !before.startsWith('//')) pathname = before;
    else if (origin && before.startsWith(origin + '/')) pathname = before.slice(origin.length);
    else if (before === origin) pathname = '/';
    if (pathname === null) continue;                 // external
    targetRel = resolves(pathname.split('?')[0] || '/');
    if (!targetRel) continue;                        // check 8 already failed this
  }

  const doc = await bodyOf(targetRel);
  if (!doc) continue;
  fragsChecked++;
  const q = frag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const present = new RegExp(`\\s(?:id|name)=["']${q}["']`).test(doc);
  if (!present) {
    const key = `${source} -> ${targetRel}#${frag}`;
    if (fragReported.has(key)) continue;
    fragReported.add(key);
    fail(`${source} links to #${frag}, which is not an id in ${targetRel}`);
    dangling++;
  }
}
if (!dangling) ok(`${fragsChecked} fragment link(s), every target id present`);

// 8b. Every event page must be REACHABLE from the agenda or the archive.
//
//     Before 2026-09-26 four of this site's five event pages were linked from
//     nowhere. They were built, live, and in the sitemap -- so nothing here
//     complained -- and the only way to arrive at one was a search result or a
//     link somebody had saved. The site did not admit to having them.
//
//     The two listings are complementary by construction (see loadAgenda), so
//     this should be structurally true. That is the reason to assert it: the
//     failure mode is a filter drifting on one side, which produces a page
//     that exists and cannot be found rather than an error.
{
  const listings = ['index.html', path.join('archives', 'index.html')];
  const linked = new Set();
  for (const name of listings) {
    const file = path.join(DIST, name);
    let text;
    try {
      text = await readFile(file, 'utf8');
    } catch (err) {
      // ENOENT is a real answer -- a build with no archive page has none to
      // read. Anything else is this check breaking, and must say so rather
      // than be swallowed: the first version of this block called a
      // readFileSync that is not imported here, caught the ReferenceError
      // with a bare `catch { continue }`, and reported "the listings are
      // empty" -- a finding about the SITE, produced by a bug in the checker.
      if (err?.code === 'ENOENT') continue;
      fail(`could not read ${name} to check reachability: ${err?.message ?? err}`);
      continue;
    }
    for (const m of text.matchAll(/href="\/evenements\/([^"#?]+?)\/?"/g)) {
      linked.add(decodeURIComponent(m[1]));
    }
  }

  const orphans = [];
  for (const f of eventPages) {
    // dist/evenements/<slug>/index.html -> <slug>
    const slug = rel(f).split(path.sep)[1];
    if (!linked.has(slug)) orphans.push(slug);
  }

  if (!eventPages.length) {
    // Already failed above; do not also print a vacuous pass here.
  } else if (!linked.size) {
    fail('neither / nor /archives/ links to any event page — the listings are empty');
  } else if (orphans.length) {
    orphans.slice(0, 5).forEach((slug) => fail(
      `/evenements/${slug}/ is built and in the sitemap but nothing links to it. ` +
      'It should be on the agenda or in the archive; it is in neither.'));
  } else {
    ok(`${eventPages.length} event page(s), every one reachable from / or /archives/`);
  }
}

// 9. The agenda and the detail pages must agree about which dates exist.
//
//    They are built from the same expansion, so this should be structurally
//    true -- which is exactly why it is worth asserting. It is the invariant
//    that a cap, a filter or a differently-sized horizon on one side would
//    break silently: the agenda would advertise a date whose own page never
//    mentions it, in the visible list or in the markup.
//
//    Direction matters. The detail page may list MORE (it shows dates a
//    reader is looking for; the agenda is a shared list), but never fewer.
const agendaRows = [];
if (index) {
  const home = await readFile(index, 'utf8');
  for (const m of home.matchAll(/<li\b[^>]*>/g)) {
    const slug = /data-event="([^"]+)"/.exec(m[0])?.[1];
    const date = /data-date="([^"]+)"/.exec(m[0])?.[1];
    if (slug && date) agendaRows.push({ slug, date });
  }
}
if (!agendaRows.length && snapshotEventCount === 0) {
  // Rien à lister et rien dans la base: l'agenda affiche son état vide, et le
  // contrôle d'orphelins qui suit n'a rien à faire. Dit à voix haute plutôt que
  // sauté en silence, pour qu'un zéro ne puisse pas passer pour une vérification.
  ok('the agenda emitted no rows, and the database has no events — the empty state is correct');
} else if (!agendaRows.length) {
  fail(`the agenda emitted no data-event/data-date rows while the database has ${snapshotEventCount ?? 'an unknown number of'} event(s)`);
} else {
  let orphans = 0;
  const cache = new Map();
  for (const { slug, date } of agendaRows) {
    if (!cache.has(slug)) {
      const f = eventPages.find((p) => path.basename(path.dirname(rel(p))) === slug);
      if (!f) { cache.set(slug, null); }
      else {
        const text = await readFile(f, 'utf8');
        const m = text.match(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/);
        let starts = new Set(), anchors = new Set();
        if (m) {
          try {
            for (const n of ldEvents(JSON.parse(m[1]))) {
              if (n.startDate) starts.add(String(n.startDate).slice(0, 10));
            }
          } catch { /* check 5 already failed on this */ }
        }
        for (const a of text.matchAll(/id="date-(\d{4}-\d{2}-\d{2})"/g)) anchors.add(a[1]);
        cache.set(slug, { starts, anchors });
      }
    }
    const page = cache.get(slug);
    if (!page) {
      fail(`the agenda lists ${slug} on ${date}, but /evenements/${slug}/ was not built`);
      orphans++;
      continue;
    }
    if (!page.starts.has(date)) {
      fail(`the agenda lists ${slug} on ${date}, but that page's JSON-LD does not mention it`);
      orphans++;
    }
    // If the page renders a dated list at all, the agenda's date must be in it.
    if (page.anchors.size && !page.anchors.has(date)) {
      fail(`the agenda lists ${slug} on ${date}, but that page's "Prochaines dates" stops short of it`);
      orphans++;
    }
  }
  if (!orphans) {
    ok(`${agendaRows.length} agenda row(s), every date present on its own page`);
  }
}

// 10. build-info.json is load-bearing, and so is its cache header.
//
//     The rebuild poller compares this file's checksum against the database
//     every ten minutes. A null checksum reads as permanent drift; a cacheable
//     copy reads as drift that has already been fixed. Both failure modes burn
//     the month's build minutes ten minutes at a time, and neither is visible
//     from looking at the site.
const infoFile = files.find((f) => rel(f) === 'build-info.json');
if (!infoFile) {
  fail('no build-info.json — the rebuild poller has nothing to compare against');
} else {
  let info;
  try { info = JSON.parse(await readFile(infoFile, 'utf8')); }
  catch { fail('build-info.json is not valid JSON'); }

  if (info) {
    if (!/^[0-9a-f]{32}$/.test(info.checksum ?? '')) {
      fail(`build-info.json checksum is not an md5: ${JSON.stringify(info.checksum)}. ` +
           'Has 20260831120000_content_checksum.sql been applied to this project?');
    } else {
      let snap = null;
      try { snap = JSON.parse(await readFile(currentSnapshotPath(), 'utf8')); } catch {}
      // Which project built this. The poller refuses to rebuild when this
      // disagrees with its own SUPABASE_URL, so it has to be here to be read.
      if (!/^[a-z0-9]{8,}$|^local$/.test(info.project_ref ?? '')) {
        fail(`build-info.json has no usable project_ref: ${JSON.stringify(info.project_ref)}`);
      } else if (snap && snap.project_ref && snap.project_ref !== info.project_ref) {
        fail('build-info.json names a different project than the snapshot');
      } else if (snap && snap.checksum && snap.checksum !== info.checksum) {
        fail('build-info.json does not carry the snapshot\'s checksum — the site would ' +
             'advertise content it was not built from');
      } else {
        ok(`build-info.json carries checksum ${info.checksum} from project ${info.project_ref}`);
      }
    }
  }

  // The header rule lives in _headers, which the asset router applies and the
  // endpoint's own Cache-Control cannot be relied on to survive.
  const headersFile = files.find((f) => rel(f) === '_headers');
  const headerText = headersFile ? await readFile(headersFile, 'utf8') : '';
  const block = headerText.split(/\n(?=\S)/).find((b) => b.trimStart().startsWith('/build-info.json'));
  if (!block || !/cache-control:\s*no-store/i.test(block)) {
    fail('_headers does not mark /build-info.json no-store — a cached copy makes the ' +
         'poller rebuild every ten minutes forever');
  } else {
    ok('/build-info.json is marked no-store');
  }
}

// 11. The privacy boundary, asserted a SECOND time against the artefact that
//     is actually permanent.
//
//     fetch-content.mjs already dies if organizers_public returns an email or
//     phone column. That check lives in the script that does the fetching,
//     which means it disappears the moment someone rewrites that script — and
//     this repository is PUBLIC. A leak into dist/ is a bad afternoon; a leak
//     into data/snapshot.json is a commit, and a commit to a public repo
//     cannot be un-published. Forks keep copies and unreachable objects stay
//     addressable, so the only remedy is rotating something that cannot be
//     rotated: somebody's phone number.
//
//     So it is checked again here, against the written file, by a different
//     script that has no reason to be edited at the same time as the other.
// contact_email_consent_at / contact_phone_consent_at joined this list on
// 2026-09-22, the day the columns were created. They are a record of what an
// organizer agreed to, not content, and organizers_public deliberately omits
// them -- so if one ever turns up in the snapshot, a view was widened by
// accident. contact_email and contact_phone are NOT here: those are public on
// purpose, and the database refuses to hold either without a consent beside it.
const FORBIDDEN_ORGANIZER_FIELDS = ['email', 'phone', 'address', 'notes',
  'contact_email_consent_at', 'contact_phone_consent_at'];
let snapshotForPrivacy = null;
try { snapshotForPrivacy = JSON.parse(await readFile(currentSnapshotPath(), 'utf8')); } catch {}

if (!snapshotForPrivacy) {
  fail('no snapshot to check for leaked contact fields — this check would pass vacuously');
} else {
  const organizers = snapshotForPrivacy.organizers ?? [];
  if (!organizers.length) {
    fail('the snapshot has no organizers — the privacy check would pass vacuously');
  } else {
    const leaked = [];
    for (const o of organizers) {
      for (const f of FORBIDDEN_ORGANIZER_FIELDS) {
        if (f in o) leaked.push(`organizer "${o.slug ?? o.id}" carries a "${f}" field`);
      }
    }
    if (leaked.length) {
      leaked.forEach((l) => fail(
        `${l} — organizers_public is the privacy boundary, and a field that is not ` +
        'in the view cannot be in this file unless the view changed. Do not publish.'));
    } else {
      ok(`${organizers.length} organizer(s), none carrying ${FORBIDDEN_ORGANIZER_FIELDS.join('/')}`);
    }
  }

  // And a WARNING, deliberately not a failure: contact details a person typed
  // into a free-text field. An organizer may legitimately put an email in an
  // event description, so failing the build here would block correct content.
  //
  // WHAT THIS WARNING IS FOR NOW. It used to say "this file is committed to a
  // PUBLIC repo, and git history is forever" -- and that stopped being true on
  // 2026-09-17, when data/snapshot.json left the index. The hazard it named is
  // gone; the check is not, because a contact detail in free text is still
  // worth a second look. Two reasons, and neither is git:
  //
  //   1. the organizer may not have meant to publish it, and
  //   2. since 2026-09-22 there is a sanctioned place for one --
  //      organizers.contact_email / .contact_phone, which record a consent and
  //      render as real links. A number in `body` is now a sign that somebody
  //      did not know the field existed, which is a fixable thing.
  const CONTACT = [
    [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, 'an email address'],
    [/(?:\+33|0)\s?[1-9](?:[\s.-]?\d{2}){4}/g, 'a French phone number'],
  ];

  // ALL EIGHT organizer-typed fields, widened 2026-09-17 from
  // ['body', 'price_note', 'location_address'].
  //
  // The old three closed three of eight doors: a phone number in `title`, or in
  // `cancellation_note` ("annulé, appelez-moi"), went unnoticed. Widening was
  // deliberately NOT done earlier, because until 2026-09-17 the Cloudflare
  // build command was `npm run build` and this script had never run on a
  // deploy -- widening a check nobody runs is how this repo got an eleven-day
  // stale grants_check.
  //
  // `teachers` is an array. The old loop skipped anything that was not a
  // string, so adding it without this join would have added a field name and
  // checked nothing -- a check that cannot report, again.
  const TYPED = [
    'title', 'location_name', 'location_address', 'teachers',
    'signup_url', 'price_note', 'body', 'cancellation_note',
  ];
  const notices = [];
  for (const e of snapshotForPrivacy.events ?? []) {
    for (const field of TYPED) {
      const raw = e[field];
      const text = Array.isArray(raw) ? raw.join(' ') : raw;
      if (typeof text !== 'string') continue;
      for (const [re, what] of CONTACT) {
        const m = text.match(re);
        if (m) notices.push(`${e.slug} .${field} contains ${what} (${m[0].slice(0, 6)}…)`);
      }
    }
  }
  if (notices.length) {
    console.log(`  WARN  ${notices.length} free-text field(s) look like contact details:`);
    notices.slice(0, 5).forEach((n) => console.log(`        ${n}`));
    console.log('        Check the organizer meant to publish it.');
    console.log('        There is a sanctioned place for one: organizers.contact_email /');
    console.log('        .contact_phone, which record a consent and render as links.');
  }
}

console.log(failures ? `\n${failures} FAILED\n` : '\nbuild output verified\n');
process.exit(failures ? 1 : 0);
