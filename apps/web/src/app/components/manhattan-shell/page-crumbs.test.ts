import type { ColumnCrumbs } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import type { MouseEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { navModuleOf, navModulePath, navModuleSectionedLabel } from '@/lib/navigation-config';
import { routes } from '@/lib/routes';
import { pageCrumbsOf, sectionOf } from './page-crumbs';

/** The value, or the test fails here: what the navigation must know. */
function known<T>(value: T | null): T {
  if (value === null) throw new Error('Not in the navigation');
  return value;
}

const DEVICES = known(sectionOf(routes.devices.list));

function page(overrides: Partial<ColumnCrumbs> = {}): ColumnCrumbs {
  return { back: { onClick: vi.fn() }, title: 'Printer', titleLoading: false, parents: [], ...overrides };
}

/** The page header's first crumb and its trail (CU-17tkuw6dnq7). */
describe('sectionOf', () => {
  it("names a page by its module, linked to the module's page", () => {
    const moduleId = known(navModuleOf(routes.devices.list));
    expect(sectionOf(`${routes.devices.list}/details`)).toEqual({
      label: navModuleSectionedLabel(moduleId),
      href: navModulePath(moduleId),
    });
  });

  it('names a page outside the navigation by its own title', () => {
    expect(sectionOf(routes.approvals)).toEqual({ label: 'Needs approval', href: routes.approvals });
    expect(sectionOf(`${routes.mingo.archive}/`)).toEqual({ label: 'Chat Archive', href: routes.mingo.archive });
  });

  it('has none for no path', () => {
    expect(sectionOf(null)).toBeNull();
  });

  // CU-17tkuw6egng: the list and its pages carry the same first crumb, named and linked as the sidebar's entry.
  describe("a `?tab=` list: its tab's module, the same crumb as its pages'", () => {
    const policies = { label: 'Policies', href: routes.monitoring.root({ tab: 'policies' }) };
    const queries = { label: 'Queries', href: routes.monitoring.root({ tab: 'queries' }) };
    const profiles = { label: 'Configuration Profiles', href: routes.monitoring.profiles };

    it.each([
      ['no tab (the default tab)', '/monitoring', '', policies],
      ['the policies tab, with a trailing slash', '/monitoring/', 'tab=policies', policies],
      ['the queries tab beside other params', '/monitoring/', 'search=port&tab=queries', queries],
      ['the profiles tab', '/monitoring/', 'tab=profiles', profiles],
    ])('%s', (_name, pathname, search, section) => {
      expect(sectionOf(pathname, search)).toEqual(section);
    });

    it.each([
      ['a policy', '/monitoring/policy/', 'id=1', policies],
      ['a query, on its own tab', '/monitoring/query/', 'id=1&tab=results', queries],
      ['a profile', '/monitoring/profiles/details/', 'id=1', profiles],
    ])("%s: its list's crumb", (_name, pathname, search, section) => {
      expect(sectionOf(pathname, search)).toEqual(section);
    });

    it("keeps a page's module when no tab rule claims its query", () => {
      expect(sectionOf(`${routes.devices.list}/`, 'tab=all')).toEqual(DEVICES);
    });
  });
});

describe('pageCrumbsOf', () => {
  it("draws a section's main page (no Back) as its section's name alone", () => {
    expect(pageCrumbsOf(DEVICES, null)).toEqual({ parents: [], current: DEVICES.label });
    expect(pageCrumbsOf(null, null)).toEqual({ parents: [], current: '' });
  });

  it('puts the section, then the levels the page passes, before its title', () => {
    const crumbs = pageCrumbsOf(DEVICES, page({ parents: [{ label: 'HP', href: routes.devices.details('1') }] }));
    expect(crumbs?.parents.map(({ label, href }) => ({ label, href }))).toEqual([
      DEVICES,
      { label: 'HP', href: routes.devices.details('1') },
    ]);
    expect(crumbs?.parents.every(parent => typeof parent.onClick === 'function')).toBe(true);
    expect(crumbs).toMatchObject({ current: 'Printer', currentLoading: false });
  });

  it('keeps the trail while the title is read', () => {
    expect(pageCrumbsOf(DEVICES, page({ title: undefined, titleLoading: true }))).toMatchObject({
      current: '',
      currentLoading: true,
    });
  });

  it('hands nothing for a page with a Back and no title (the header keeps the Back)', () => {
    expect(pageCrumbsOf(DEVICES, page({ title: undefined }))).toBeNull();
  });
  it('starts with the section the page names instead of its module (CU-17tkuw6e71m)', () => {
    const crumbs = pageCrumbsOf(
      DEVICES,
      page({
        title: 'Trash',
        section: { label: 'Customers', href: routes.customers.list() },
        parents: [{ label: 'Acme', href: '/customers/details?id=7' }],
      }),
    );
    expect(crumbs?.parents.map(({ label, href }) => [label, href])).toEqual([
      ['Customers', routes.customers.list()],
      ['Acme', '/customers/details?id=7'],
    ]);
  });

  it("keeps a level's own click, after the page's onLeave (CU-17tkuw6e71m)", () => {
    const calls: string[] = [];
    const own = vi.fn(() => calls.push('own'));
    const crumbs = pageCrumbsOf(
      DEVICES,
      page({
        parents: [{ label: 'Audit log', href: '/logs-page?tab=audit', onClick: own }],
        onLeave: () => calls.push('leave'),
      }),
    );
    const event = { preventDefault: vi.fn() } as unknown as MouseEvent<HTMLAnchorElement>;
    crumbs?.parents[1]?.onClick?.(event);
    expect(own).toHaveBeenCalledWith(event);
    expect(calls).toEqual(['leave', 'own']);
  });
});
