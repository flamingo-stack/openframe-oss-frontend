/**
 * Every page has a first crumb (CU-17tkuw6h6dc): its module in the navigation (`navigation-config.tsx`, the module's
 * `prefixes`), or its entry in `PAGES_OUTSIDE_NAV` (`page-crumbs.ts`). A page under a path neither knows gets no first
 * crumb, and its header's trail starts at its own levels, while type-check and every other test stay green. A page
 * that rightly has none (it draws no trail) goes on `PAGES_WITHOUT_SECTION` below, with its reason.
 *
 * This guards the first crumb only. The other lists breadcrumbs and Back read (`CUSTOMER_PAGES`, `SESSION_PATHS`,
 * `AUDIT_LIST_PAGES`) have their own guards or none: docs/agents/breadcrumbs.md, "What guards each list".
 */

import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sectionOf } from './page-crumbs';

/** The app's pages: `src/app/(app)`, walked with `node:fs` (Vite's import glob skips a checkout under a dot folder). */
const APP_PAGES_DIR = join(import.meta.dirname, '..', '..', '(app)');

/** The pages that have no first crumb on purpose, each with why. */
const PAGES_WITHOUT_SECTION: Readonly<Record<string, string>> = {
  '/checkout/cancel': "Stripe's return page: a result card, reached only by a full navigation from Stripe",
  '/checkout/success': "Stripe's return page: a result card, reached only by a full navigation from Stripe",
  '/mingo': 'Start Work: its header is its title alone, no trail',
  '/mingo/chat': "A chat's own page: the chat's header is its header",
  '/setup': 'The setup wizard: the app shell draws it bare, with no header',
};

/** The URL path of each `page.tsx` under `dir`: route groups (`(app)`) dropped, as Next drops them. */
function pagePaths(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter(file => file === 'page.tsx' || file.endsWith(`${sep}page.tsx`))
    .map(file => {
      const segments = relative(dir, join(dir, file)).split(sep).slice(0, -1);
      return `/${segments.filter(segment => !/^\(.*\)$/.test(segment)).join('/')}`;
    })
    .sort();
}

/** A page has a first crumb in both shells' navigations: Manhattan v2's sectioned one and the OSS shell's flat one. */
function hasSection(path: string): boolean {
  return sectionOf(path, '', 'sectioned') !== null && sectionOf(path, '', 'flat') !== null;
}

/**
 * What the walk finds wrong: `missing`, the pages with no first crumb that are not exceptions; `stale`, the exceptions
 * that are no longer pages, or that now have a first crumb.
 */
function pagesWithoutSection(
  paths: readonly string[],
  exceptions: Readonly<Record<string, string>>,
  section: (path: string) => boolean = hasSection,
): { missing: string[]; stale: string[] } {
  const missing = paths.filter(path => !section(path) && !(path in exceptions));
  const stale = Object.keys(exceptions).filter(path => !paths.includes(path) || section(path));
  return { missing, stale };
}

const FIX =
  'Give each page a module (its prefix in navigation-config.tsx), an entry in PAGES_OUTSIDE_NAV (page-crumbs.ts), ' +
  'or, if it draws no trail, a line in PAGES_WITHOUT_SECTION with the reason (docs/agents/breadcrumbs.md).';

describe('every page has a first crumb', () => {
  const paths = pagePaths(APP_PAGES_DIR);
  const { missing, stale } = pagesWithoutSection(paths, PAGES_WITHOUT_SECTION);

  it('finds the pages', () => {
    expect(paths.length).toBeGreaterThan(100);
    expect(paths).toContain('/devices/details');
  });

  it('in a module or in PAGES_OUTSIDE_NAV', () => {
    expect(missing, `Pages with no first crumb: ${missing.join(', ')}. ${FIX}`).toEqual([]);
  });

  it('PAGES_WITHOUT_SECTION lists only pages that still have none', () => {
    expect(stale, `Not pages, or pages that now have a first crumb: ${stale.join(', ')}. Remove them.`).toEqual([]);
  });
});

describe('pagesWithoutSection', () => {
  const knows = (path: string) => path.startsWith('/devices');

  it('names a page under a new top-level path with no module', () => {
    expect(pagesWithoutSection(['/devices/details', '/new-area'], {}, knows).missing).toEqual(['/new-area']);
  });

  it('a page under a known module, or on the exceptions, is fine', () => {
    expect(pagesWithoutSection(['/devices/new-thing', '/setup'], { '/setup': 'bare' }, knows)).toEqual({
      missing: [],
      stale: [],
    });
  });

  it('an exception that is no longer a page, or now has a first crumb, is stale', () => {
    expect(
      pagesWithoutSection(['/devices/details'], { '/gone': 'removed', '/devices/details': 'now known' }, knows).stale,
    ).toEqual(['/gone', '/devices/details']);
  });

  it('reads the real navigation: a new top-level path has no first crumb, a page under a module has one', () => {
    expect(hasSection('/new-area')).toBe(false);
    expect(hasSection('/devices/new-thing')).toBe(true);
    expect(hasSection('/notifications')).toBe(true);
  });
});
