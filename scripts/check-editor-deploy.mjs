/**
 * Is editor.nissartango.fr serving what editor/public/ holds?
 *
 *     npm run check:editor
 *
 * WHY THIS EXISTS. The editor is a SEPARATE deployment with no trigger. The
 * public site rebuilds on a push to `main` and again whenever the poller sees
 * the content checksum move; the editor changes only when somebody types
 * `npm run deploy:editor`. So a shared file -- tokens.css, format.js,
 * fonts.css, each of which is a verbatim copy of something under src/ --
 * reaches the site automatically and the editor not at all.
 *
 * That is not hypothetical. Measured 2026-12-08: a deploy uploaded THREE files
 * when two had been edited, and the third was tokens.css, last changed on
 * 2026-10-24. The editor had been serving October's shell width and gutter for
 * six weeks. Nothing was broken, nothing was logged, and the only reason it
 * surfaced is that wrangler prints the names of the files it uploads.
 *
 * WHAT IT IS NOT. One-directional, and deliberately so: it walks the LOCAL
 * directory and asks the origin for each file. A file that was deployed and
 * has since been deleted locally is invisible to it, because the assets API
 * gives no listing to compare against. That is the lesser hazard -- a stale
 * extra file serves nothing new -- and claiming otherwise would be the kind of
 * check that reads clean because it stopped looking.
 *
 * THE ASYMMETRY IS THE WHOLE TEST, same as `built_at` for the public site. A
 * cache can only ever hand back something OLDER than the truth, never newer.
 * So a byte-for-byte MATCH is conclusive -- nothing could have faked it -- and
 * a mismatch is only a claim until it survives revalidation. Hence the
 * `Cache-Control: no-cache` / `Pragma: no-cache` pair on every request, which
 * is what forced the edge to revalidate on 2026-10-01 when `?t=<epoch>` did
 * not: the asset is keyed by PATH, so a query string changed nothing and two
 * of four files came back as the previous version with
 * `cf-cache-status: HIT`.
 *
 * SERVING RULES, measured against the live origin 2026-12-08 rather than
 * assumed:
 *
 *     /_headers                 404  -- config, consumed at deploy, not served
 *     /aide/index.html          307  -- redirects to the directory
 *     /index.html               307  -- same
 *     /aide/                    200
 *     /                         200
 *     /format.js                200
 *     /fonts/<any>.woff2        200
 *
 * So an `index.html` is requested at its DIRECTORY with a trailing slash, and
 * `_headers` is skipped rather than reported as missing.
 *
 * NOT part of `npm run check`, on purpose. That gate runs before a push, and
 * the honest state at that moment is often "the editor has not been deployed
 * yet, because I am still pushing" -- which this would report as a failure.
 * Run it after `npm run deploy:editor`, or whenever you want to know whether
 * the two have drifted apart.
 */
import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../editor/public/', import.meta.url));
const ORIGIN = (process.argv[2] || 'https://editor.nissartango.fr').replace(/\/+$/, '');

/** Uploaded as configuration and never served. A 404 here is correct. */
const NOT_SERVED = new Set(['_headers', '_redirects']);

const sha = (buf) => createHash('sha256').update(buf).digest('hex');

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

/** editor/public/aide/index.html -> /aide/ ; editor/public/format.js -> /format.js */
function servedPath(rel) {
  const parts = rel.split(path.sep);
  if (parts[parts.length - 1] === 'index.html') {
    parts.pop();
    return `/${parts.join('/')}${parts.length ? '/' : ''}`;
  }
  return `/${parts.join('/')}`;
}

const files = (await walk(ROOT)).map((f) => path.relative(ROOT, f)).sort();
const checked = files.filter((f) => !NOT_SERVED.has(f.split(path.sep).join('/')));
const skipped = files.length - checked.length;

console.log(`\nchecking ${checked.length} file(s) against ${ORIGIN}`);
if (skipped) console.log(`  (${skipped} not served by design: ${[...NOT_SERVED].join(', ')})`);
console.log();

let matched = 0;
for (const rel of checked) {
  const url = ORIGIN + servedPath(rel);
  const local = await readFile(path.join(ROOT, rel));

  let res;
  try {
    res = await fetch(url, {
      redirect: 'manual',
      headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
    });
  } catch (err) {
    fail(`${rel} — request failed: ${err.message}`);
    continue;
  }

  if (res.status !== 200) {
    // A redirect means servedPath() got the rule wrong; a 404 means the file
    // has never been deployed. Different faults, so say which.
    const why = res.status >= 300 && res.status < 400
      ? `${res.status} to ${res.headers.get('location')} — servedPath() is wrong for this file`
      : `${res.status} — not deployed?`;
    fail(`${rel} — ${url} returned ${why}`);
    continue;
  }

  const served = Buffer.from(await res.arrayBuffer());
  if (sha(served) === sha(local)) { matched++; continue; }

  fail(`${rel} — served copy differs from local `
    + `(local ${local.length}B, served ${served.length}B). `
    + 'Fetched with revalidation headers, so this is not the cache: run '
    + '`npm run deploy:editor`.');
}

console.log();
if (failures) {
  console.error(`${matched} file(s) match, ${failures} do NOT. `
    + 'The editor is behind this working tree.\n');
  process.exit(1);
}
ok(`all ${matched} served file(s) match editor/public/ byte for byte`);
console.log('\neditor deployment verified\n');
