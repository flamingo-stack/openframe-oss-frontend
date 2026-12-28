import type { ColumnCrumbs } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import type { MouseEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { navModuleFlatLabel, navModuleOf, navModulePath, navModuleSectionedLabel } from '@/lib/navigation-config';
import { routes } from '@/lib/routes';
import {
  isBelowSection,
  type PageSection,
  sectionOf,
  pageCrumbsOf as toPageCrumbs,
  pageTrailOf as toPageTrail,
  sectionTrailOf as toSectionTrail,
} from './page-crumbs';

const push = vi.fn();
const pageCrumbsOf = (section: PageSection | null, read: ColumnCrumbs | null) => toPageCrumbs(section, read, push);
const pageTrailOf = (section: PageSection | null, read: ColumnCrumbs | null) => toPageTrail(section, read, push);
const sectionTrailOf = (section: PageSection) => toSectionTrail(section, push);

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

  it("names it as the OSS shell's classic sidebar does, for its crumb row (CU-17tkuw6e71m)", () => {
    const moduleId = known(navModuleOf(routes.scripts.schedules.list));
    expect(sectionOf(routes.scripts.schedules.list, '', 'flat')).toEqual({
      label: navModuleFlatLabel(moduleId),
      href: navModulePath(moduleId),
    });
    expect(navModuleFlatLabel(moduleId)).not.toBe(navModuleSectionedLabel(moduleId));
  });

  it("keeps a ?tab= view under its page's module in the classic sidebar, which has no entry per tab", () => {
    const moduleId = known(navModuleOf('/monitoring'));
    expect(sectionOf('/monitoring', 'tab=queries', 'flat')).toEqual({
      label: navModuleFlatLabel(moduleId),
      href: navModulePath(moduleId),
    });
    expect(sectionOf('/monitoring', 'tab=queries')).not.toEqual(sectionOf('/monitoring', 'tab=queries', 'flat'));
  });

  it('names a page outside the navigation by its own title', () => {
    expect(sectionOf(routes.approvals)).toEqual({ label: 'Needs approval', href: routes.approvals });
    expect(sectionOf(`${routes.mingo.archive}/`)).toEqual({ label: 'Chat Archive', href: routes.mingo.archive });
  });

  it('starts the pages of the Mingo section at Mingo ("Mingo / Memory"), on any tab', () => {
    const MINGO = { label: 'Mingo', href: routes.mingo.home };
    expect(sectionOf(routes.mingo.customization())).toEqual({
      label: 'Customization',
      href: routes.mingo.customization(),
      group: MINGO,
    });
    expect(sectionOf(routes.mingo.customization(), 'tab=fae')).toMatchObject({ label: 'Customization', group: MINGO });
    expect(sectionOf(routes.mingo.settings())).toEqual({
      label: 'Settings',
      href: routes.mingo.settings(),
      group: MINGO,
    });
    expect(sectionOf(routes.mingo.settings(), '', 'flat')).toMatchObject({ label: 'Settings', group: MINGO });
    expect(sectionOf(routes.mingo.memory())).toEqual({ label: 'Memory', href: routes.mingo.memory(), group: MINGO });
    expect(sectionOf(routes.mingo.memory(), 'tab=notes')).toMatchObject({ label: 'Memory', group: MINGO });
    expect(sectionOf(routes.mingo.archive)).not.toHaveProperty('group');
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

/** Which pages the header gives a row before they hand it their trail. */
describe('isBelowSection', () => {
  const below = (address: string) => {
    const [pathname = '', search = ''] = address.split('?');
    return isBelowSection(pathname, sectionOf(pathname, search));
  };

  it.each([
    routes.tickets.statuses,
    `${routes.tickets.statuses}/`,
    routes.devices.details('1'),
    `${routes.devices.details('1')}&tab=incidents`,
    routes.devices.trash(),
    routes.scripts.schedules.new,
    // A list's pages at a path that is not under it: the log's, a policy's, a check's.
    '/log-details?id=1',
    '/monitoring/policy?id=1',
    '/monitoring/check?id=1',
    '/settings/employees',
    routes.software.osSettings,
    routes.software.osUpdate('1'),
    '/help-center/legal/terms-of-service',
  ])('%s: a page under its section', address => {
    expect(below(address)).toBe(true);
  });

  // Every page of the app without a Back that is no chat page: a new one of them without an entry here has the row
  // on a phone, its section's link over a title of its own.
  it.each([
    '/approvals',
    '/cloud-tenant-management',
    '/customers',
    '/dashboard',
    '/devices',
    '/devices/',
    '/devices/remote-sessions',
    '/help-center',
    '/incidents',
    '/knowledge-base',
    '/logs-page',
    '/logs-page?tab=audit-log',
    '/mingo/archive',
    '/mingo/memory',
    '/monitoring',
    '/monitoring?tab=policies',
    '/monitoring?tab=queries',
    '/monitoring?tab=profiles',
    '/monitoring/checks',
    '/notifications',
    '/scripts',
    '/scripts/schedules',
    '/settings',
    '/software',
    '/software/actions',
    '/software/actions/',
    '/software/os',
    '/software/vulnerabilities',
    '/tickets',
    '/users',
    '/worktime',
    // No section: nothing to draw a trail from.
    '/checkout/success',
    '/setup',
  ])('%s: a list of its own', address => {
    expect(below(address)).toBe(false);
  });
});

describe('sectionTrailOf', () => {
  it('is the section as the whole trail will draw it, a link with its click', () => {
    const start = sectionTrailOf(DEVICES);
    const whole = pageCrumbsOf(DEVICES, page());
    expect(start).not.toHaveProperty('current');
    expect(start.parents).toEqual([{ ...DEVICES, onClick: expect.any(Function) }]);
    expect(whole?.parents[0]).toMatchObject(DEVICES);
  });
});

describe('pageCrumbsOf', () => {
  it("draws a section's main page (no Back) as its section's name alone", () => {
    expect(pageCrumbsOf(DEVICES, null)).toEqual({ parents: [], current: DEVICES.label });
    expect(pageCrumbsOf(null, null)).toEqual({ parents: [], current: '' });
  });

  it("draws Mingo's settings pages as Mingo, a link to its page, then the page", () => {
    const crumbs = pageCrumbsOf(known(sectionOf(routes.mingo.customization())), null);
    expect(crumbs).toEqual({
      parents: [{ label: 'Mingo', href: routes.mingo.home, onClick: expect.any(Function) }],
      current: 'Customization',
    });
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

  it('draws a page with a Back and no title as its levels alone, the last a link: no Back (CU-17tkuw6e71m)', () => {
    const crumbs = pageCrumbsOf(DEVICES, page({ title: undefined }));
    expect(crumbs?.parents.map(({ label, href }) => ({ label, href }))).toEqual([DEVICES]);
    expect(crumbs?.parents[0]?.onClick).toBeTypeOf('function');
    expect(crumbs).not.toHaveProperty('current');
    expect(pageCrumbsOf(null, page({ title: undefined }))).toBeNull();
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

/** The OSS shell's crumb row, in place of the page's Back (CU-17tkuw6e71m). */
describe('pageTrailOf', () => {
  it("draws nothing for a page without a Back (a section's main page)", () => {
    expect(pageTrailOf(DEVICES, null)).toBeNull();
  });

  it('draws the section, the levels the page passes, each a link, then the page itself', () => {
    const trail = pageTrailOf(DEVICES, page({ parents: [{ label: 'HP', href: routes.devices.details('1') }] }));
    expect(trail?.parents.map(({ label, href }) => ({ label, href }))).toEqual([
      DEVICES,
      { label: 'HP', href: routes.devices.details('1') },
    ]);
    expect(trail?.parents.every(parent => typeof parent.onClick === 'function')).toBe(true);
    expect(trail).toMatchObject({ current: 'Printer', currentLoading: false });
  });

  it("keeps the page's place while its title loads", () => {
    expect(pageTrailOf(DEVICES, page({ title: undefined, titleLoading: true }))).toMatchObject({
      current: '',
      currentLoading: true,
    });
  });

  it('starts at the section the page names instead, and keeps it for a page without a title', () => {
    const customers = { label: 'Customers', href: routes.customers.list() };
    expect(pageTrailOf(DEVICES, page({ title: 'Trash', section: customers }))?.parents[0]).toMatchObject(customers);
    const untitled = pageTrailOf(DEVICES, page({ title: undefined }));
    expect(untitled?.parents.map(({ label }) => label)).toEqual([DEVICES.label]);
    expect(untitled).not.toHaveProperty('current');
    expect(pageTrailOf(null, page({ title: undefined }))).toBeNull();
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
