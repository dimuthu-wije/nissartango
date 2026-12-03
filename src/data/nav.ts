/**
 * The site's navigation, in ONE place.
 *
 * Until 2026-10-09 there was no navigation at all: the header held the
 * wordmark and nothing else, and /archives/ was reachable only from a line at
 * the bottom of the agenda. Four of five event pages had already been
 * unreachable once for the same reason (Outstanding 4), which is what the
 * build's reachability check exists to stop happening again.
 *
 * Blog, articles, contacts and media are coming. Adding one is a line here,
 * which is the whole point of the array: a nav assembled in the layout's
 * markup is a nav that gets edited in two places the day a page is renamed.
 *
 * TRAILING SLASH, ALWAYS. Cloudflare's asset router serves <slug>/index.html
 * at /<slug>/ and 301s the bare /<slug>. verify-build check 8 fails on any
 * emitted URL that would redirect, so an entry written without the slash is a
 * failed build rather than a slow link -- which is the right way round.
 */
export interface NavItem {
  href: string;
  label: string;
  /**
   * A SECTION this entry jumps to, which may not be on the page.
   *
   * An entry pointing at `/#evenements` is a broken link on any build where
   * the agenda has nothing to put in that section: index.astro renders it
   * under `later.length > 0`, so with one event in the database there is no
   * `id="evenements"` and the menu item silently scrolls to the top instead.
   *
   * MEASURED LIVE, 2026-12-03, not predicted: the served home page carried
   * `/#evenements` in the nav and no matching id anywhere in the document.
   * It had been that way since the entry was added.
   */
  needsSection?: string;
}

/* Évènements is a SECTION of the agenda, not a page, so its entry is a
 * fragment. isCurrent never matches it, which is correct -- a section is not
 * a page and should not be marked as the current one.
 *
 * THE FRAGMENT USED TO BE DESCRIBED AS SAFE HERE because "verify-build check
 * 8 strips #... before resolving, so it is checked as `/` and passes". That
 * sentence was true and was the hole: passing a check that had stopped
 * looking is not the same as working, and the link was dead on the live site
 * for as long as it existed. check 8c now resolves the fragment itself, and
 * navFor() below stops the entry being emitted when the section is absent.
 *
 * Order follows the page: the two blocks of the agenda, then the archive. */
export const NAV: NavItem[] = [
  { href: '/', label: 'Agenda' },
  { href: '/#evenements', label: 'Évènements', needsSection: 'evenements' },
  { href: '/archives/', label: 'Archives' },
];

/**
 * The entries to render, given the sections this build actually emitted.
 *
 * A fragment entry is dropped when its target is not there. Hiding it beats
 * the alternatives: pointing it at a page that does not exist is a 404, and
 * leaving it in place is a menu item that does nothing, which is worse than
 * one that is absent because it looks like the site is broken rather than
 * like the agenda is quiet.
 *
 * Keyed by NAME and not by href so the two cannot drift -- the filter does
 * not need to know how the link is spelled, which is what would have to be
 * duplicated here otherwise.
 */
export function navFor(sections: Iterable<string>): NavItem[] {
  const present = new Set(sections);
  return NAV.filter((i) => !i.needsSection || present.has(i.needsSection));
}

/**
 * Whether a nav entry describes the page being rendered.
 *
 * EXACT MATCH, deliberately, not a prefix. An event page is reachable from
 * both listings and belongs to whichever one still lists it -- the agenda if
 * it is upcoming, the archive once it is not -- and the layout cannot know
 * which. Marking "Agenda" current on every /evenements/ page would be a
 * guess that is wrong half the time, so no entry is marked there at all and
 * the page's own "← Agenda" link does the work.
 */
export function isCurrent(href: string, pathname: string): boolean {
  const norm = (p: string) => (p.endsWith('/') ? p : `${p}/`);
  return norm(href) === norm(pathname);
}
