/* oxlint-disable no-unsafe-optional-chaining -- `(value?.field as Type).other` throws when `value` is missing, and in
 * a test that is the failure it should be. */
import { resolveNavigationActive } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import type { NavigationSidebarItem } from '@flamingo-stack/openframe-frontend-core/types/navigation';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { areaOfPage } from '@/app/components/access/page-area.fixtures';
import type { UnreadCountsByCategory } from '@/app/components/notifications/unread-counts-hydrator';
import { NotificationCategory } from '@/generated/schema-enums';
import { ACCESS_AREAS } from './access';
import {
  getGroupedNavigationItems,
  getNavigationItems,
  getSectionedNavigationItems,
  NAVIGATION_LOADING_ROWS,
  type NavigationFlags,
  type OnboardingNavState,
  sectionedNavigationLoadingRows,
} from './navigation-config';
import { routes } from './routes';

type AppMode = 'oss-tenant' | 'saas-tenant' | 'saas-shared';

/** `window.__ENV` is what next-runtime-env's `env()` reads in the browser — and `app-mode.ts` with it. */
function setAppMode(mode: AppMode | undefined) {
  window.__ENV = (mode === undefined ? {} : { NEXT_PUBLIC_APP_MODE: mode }) as typeof window.__ENV;
}

afterEach(() => setAppMode(undefined));

/** Every category the schema knows, each with its own count, so a badge names the category it came from. */
const ALL_UNREAD: UnreadCountsByCategory = Object.fromEntries(
  Object.values(NotificationCategory).map((category, index) => [category, index + 1]),
);

type ExistingFlags = Omit<NavigationFlags, 'windowsMdmProfiles' | 'mingoMemory'>;

const FLAG_COMBOS: ExistingFlags[] = [false, true].flatMap(insights =>
  [false, true].flatMap(softwareManagement =>
    [false, true].flatMap(tenantManagement =>
      // Checks sits on top of Incidents, so its flag rides with `insights`; its own gate has a test below.
      [false, true].map(tenantManagementV2 => ({
        insights,
        insightCheckSettings: insights,
        softwareManagement,
        tenantManagement,
        tenantManagementV2,
      })),
    ),
  ),
);

const ONBOARDING_CASES: Array<OnboardingNavState | undefined> = [undefined, { inProgress: true, remaining: 3 }];

/**
 * One line per entry, every field the core sidebar reads, plus the entry's own key set: a field
 * that starts riding along (a `match`, `children`) changes the line even when the sidebar would
 * draw the same thing.
 */
function describeItem(item: NavigationSidebarItem): string {
  const icon = item.icon as ReactElement<{ size?: number }>;
  const iconName = (icon.type as { name?: string }).name;
  return [
    item.id,
    item.label,
    item.path ?? '-',
    item.section ?? 'primary',
    item.badge ?? '-',
    `unread=${item.unreadCount ?? 0}`,
    item.isActive ? 'ACTIVE' : '-',
    `${iconName}@${icon.props.size}`,
    `keys=${Object.keys(item).sort().join(',')}`,
  ].join(' | ');
}

function flagsLabel(flags: ExistingFlags): string {
  return Object.entries(flags)
    .map(([name, on]) => `${name}:${on ? 'on' : 'off'}`)
    .join(' ');
}

/**
 * The classic shell's sidebar (`getNavigationItems`) must not move while the Mingo-first shell
 * grows a grouped one out of the same module table. The snapshot was recorded from the
 * implementation BEFORE that table existed; a diff in it is a change to the classic shell.
 */
describe('flat navigation (classic shell)', () => {
  it('is unchanged for every app mode × flag × onboarding combination', () => {
    const output: Record<string, string[]> = {};
    for (const mode of ['oss-tenant', 'saas-tenant'] as const) {
      setAppMode(mode);
      for (const flags of FLAG_COMBOS) {
        for (const onboarding of ONBOARDING_CASES) {
          const key = `${mode} | ${flagsLabel(flags)} | onboarding:${onboarding ? 'in-progress' : 'none'}`;
          output[key] = getNavigationItems(
            '/devices',
            { ...flags, windowsMdmProfiles: true, mingoMemory: true },
            ALL_UNREAD,
            onboarding,
          ).map(describeItem);
        }
      }
    }
    expect(output).toMatchSnapshot();
  });

  it('marks the same entry active for every route', () => {
    setAppMode('saas-tenant');
    const allOn: NavigationFlags = {
      insights: true,
      insightCheckSettings: true,
      windowsMdmProfiles: true,
      softwareManagement: true,
      tenantManagement: true,
      tenantManagementV2: true,
      mingoMemory: true,
    };
    const pathnames = [
      '/',
      '/dashboard',
      '/onboarding',
      '/incidents',
      '/incidents/details',
      '/customers',
      '/customers/details',
      '/devices',
      '/devices/details',
      '/devicesx',
      '/scripts',
      '/scripts/schedules',
      '/scripts/schedules/details',
      '/monitoring',
      '/monitoring/policy',
      '/monitoring/query',
      '/software',
      '/software/vulnerabilities',
      '/software/vulnerability',
      '/logs-page',
      '/log-details',
      '/tickets',
      '/tickets/dialog',
      '/worktime',
      '/cloud-tenant-management',
      '/cloud-tenant-management/details',
      '/knowledge-base',
      '/help-center',
      '/help-center/knowledge-base',
      '/settings',
      '/settings/billing-usage',
      '/notifications',
      '/mingo',
      '/mingo/chat',
      '/approvals',
    ];
    const active = Object.fromEntries(
      pathnames.map(pathname => [
        pathname,
        getNavigationItems(pathname, allOn, undefined, { inProgress: true, remaining: 1 })
          .filter(item => item.isActive)
          .map(item => item.id)
          .join(','),
      ]),
    );
    expect(active).toMatchSnapshot();
  });

  it('is empty in the auth-only app mode', () => {
    setAppMode('saas-shared');
    const allOn: NavigationFlags = {
      insights: true,
      insightCheckSettings: true,
      windowsMdmProfiles: true,
      softwareManagement: true,
      tenantManagement: true,
      tenantManagementV2: true,
      mingoMemory: true,
    };
    expect(getNavigationItems('/devices', allOn, ALL_UNREAD, { inProgress: true, remaining: 2 })).toEqual([]);
  });
});

const ALL_ON: NavigationFlags = {
  insights: true,
  insightCheckSettings: true,
  windowsMdmProfiles: true,
  softwareManagement: true,
  tenantManagement: true,
  tenantManagementV2: true,
  mingoMemory: true,
};
const ALL_OFF: NavigationFlags = {
  insights: false,
  insightCheckSettings: false,
  windowsMdmProfiles: false,
  softwareManagement: false,
  tenantManagement: false,
  tenantManagementV2: false,
  mingoMemory: false,
};

/** `group: child, child` per top-level entry; a leaf is its id alone, `[secondary]` marks the bottom block. */
function outline(items: NavigationSidebarItem[]): string[] {
  return items.map(item => {
    const head = item.section === 'secondary' ? `[secondary] ${item.id}` : item.id;
    return item.children ? `${head}: ${item.children.map(child => child.id).join(', ')}` : head;
  });
}

describe('grouped navigation (Mingo-first shell)', () => {
  it('arranges every module of the saas tenant in the Figma groups, then Knowledge Base, with no Dashboard', () => {
    setAppMode('saas-tenant');
    expect(outline(getGroupedNavigationItems(ALL_ON))).toEqual([
      'inventory: organizations, devices, software, users, integrations',
      'service-desk: tickets, worktime',
      'automation: scripts, schedules, policies, profiles, queries',
      'monitor: incidents, checks, logs',
      'knowledge-base',
    ]);
  });

  it('has no bottom block: Help Center and Settings are in the account menu, so the chat history gets the height', () => {
    setAppMode('saas-tenant');
    const items = getGroupedNavigationItems(ALL_ON, ALL_UNREAD);
    const ids = items.flatMap(item => [item, ...(item.children ?? [])]).map(item => item.id);
    expect(items.some(item => item.section === 'secondary')).toBe(false);
    expect(ids).not.toContain('help-center');
    expect(ids).not.toContain('settings');
    // The placeholder is as tall as the loaded tree: four groups and Knowledge Base.
    expect(NAVIGATION_LOADING_ROWS.grouped).toEqual({ primary: 5, secondary: 0 });
  });

  it('only exposes Windows profiles on the SaaS tenant when the flag is on', () => {
    const hasProfiles = (flags: NavigationFlags) =>
      getSectionedNavigationItems(flags).some(item => item.children?.some(child => child.id === 'profiles'));

    setAppMode('saas-tenant');
    expect(hasProfiles(ALL_ON)).toBe(true);
    expect(hasProfiles({ ...ALL_ON, windowsMdmProfiles: false })).toBe(false);

    setAppMode('oss-tenant');
    expect(hasProfiles(ALL_ON)).toBe(false);
  });

  it('keeps an oss tenant with every flag off to the ungated modules', () => {
    setAppMode('oss-tenant');
    expect(outline(getGroupedNavigationItems(ALL_OFF))).toEqual([
      'inventory: organizations, devices',
      'service-desk: worktime',
      'automation: scripts, schedules, policies, queries',
      'monitor: logs',
      'knowledge-base',
    ]);
  });

  it('applies the classic gates to the same modules, in every mode × flag combination', () => {
    for (const mode of ['oss-tenant', 'saas-tenant'] as const) {
      setAppMode(mode);
      const saas = mode === 'saas-tenant';
      for (const flags of FLAG_COMBOS) {
        const grouped = getGroupedNavigationItems({ ...flags, windowsMdmProfiles: true, mingoMemory: true }).flatMap(
          item => [item, ...(item.children ?? [])],
        );
        const flat = getNavigationItems('/', { ...flags, windowsMdmProfiles: true, mingoMemory: true });
        const has = (items: NavigationSidebarItem[], id: string) => items.some(item => item.id === id);
        const context = `${mode} ${flagsLabel(flags)}`;

        expect(has(grouped, 'tickets'), context).toBe(saas);
        expect(has(grouped, 'incidents'), context).toBe(saas && flags.insights);
        expect(has(grouped, 'checks'), context).toBe(saas && flags.insights && flags.insightCheckSettings);
        expect(has(grouped, 'software'), context).toBe(flags.softwareManagement);
        expect(has(grouped, 'integrations'), context).toBe(flags.tenantManagement);
        expect(has(grouped, 'users'), context).toBe(flags.tenantManagement && flags.tenantManagementV2);
        expect(has(grouped, 'dashboard') || has(grouped, 'monitoring'), context).toBe(false);
        // Every module both sidebars show is gated the same way in both.
        for (const id of ['tickets', 'incidents', 'software', 'integrations', 'users', 'organizations', 'logs']) {
          expect(has(grouped, id), `${context} ${id}`).toBe(has(flat, id));
        }
      }
    }
  });

  it('labels Cloud tenants by its Figma name and stamps the flagged modules Beta', () => {
    setAppMode('saas-tenant');
    const children = getGroupedNavigationItems(ALL_ON).flatMap(item => item.children ?? []);
    const byId = Object.fromEntries(children.map(child => [child.id, child]));
    expect(byId.integrations).toMatchObject({ label: 'Cloud tenants', badge: 'Beta' });
    expect(byId.software.badge).toBe('Beta');
    expect(byId.incidents.badge).toBe('Beta');
  });

  it('counts unread notifications on the module of their category, and the sum on its group', () => {
    setAppMode('saas-tenant');
    const items = getGroupedNavigationItems(ALL_ON, ALL_UNREAD);
    const unread = Object.fromEntries(
      items
        .flatMap(item => [item, ...(item.children ?? [])])
        .filter(item => item.unreadCount)
        .map(item => [item.id, item.unreadCount]),
    );
    const n = (category: NotificationCategory) => ALL_UNREAD[category] ?? 0;
    expect(unread).toEqual({
      organizations: n('CUSTOMERS'),
      devices: n('DEVICES'),
      // Not counted by the classic sidebar; the grouped one wires it.
      software: n('SOFTWARE'),
      inventory: n('CUSTOMERS') + n('DEVICES') + n('SOFTWARE'),
      tickets: n('TICKETS'),
      'service-desk': n('TICKETS'),
      scripts: n('SCRIPTS'),
      policies: n('MONITORING'),
      automation: n('SCRIPTS') + n('MONITORING'),
      incidents: n('INSIGHTS'),
      logs: n('LOGS'),
      monitor: n('INSIGHTS') + n('LOGS'),
    });
  });

  it('resolves one active entry per route through the entries’ own match rules', () => {
    setAppMode('saas-tenant');
    const items = getGroupedNavigationItems(ALL_ON);
    const activeAt = (currentPath: string) => {
      const { activeId, groupId } = resolveNavigationActive(items, { currentPath, includeChildren: true });
      return groupId ? `${groupId}/${activeId}` : (activeId ?? '');
    };
    expect(
      Object.fromEntries(
        [
          '/mingo',
          '/mingo/chat?id=d-1',
          '/approvals',
          '/dashboard',
          '/onboarding',
          '/customers/details?id=1',
          '/devices',
          '/devicesx',
          '/software',
          '/software/actions',
          '/software/vulnerabilities',
          '/software/vulnerability?id=CVE-1',
          '/cloud-tenant-management/details?id=1',
          '/tickets/dialog?id=1',
          '/worktime',
          '/scripts',
          '/scripts/details?id=1',
          '/scripts/schedules',
          '/scripts/schedules/details?id=1',
          '/monitoring',
          '/monitoring?tab=policies',
          '/monitoring?tab=queries',
          '/monitoring/policy?id=1',
          '/monitoring/query?id=1',
          '/monitoring/checks',
          '/monitoring/check?id=resource-win-disk-low',
          '/incidents',
          '/logs-page',
          '/log-details?id=1',
          '/knowledge-base',
          '/help-center/knowledge-base',
          '/settings/billing-usage',
          '/notifications',
        ].map(path => [path, activeAt(path)]),
      ),
    ).toEqual({
      '/mingo': '',
      '/mingo/chat?id=d-1': '',
      '/approvals': '',
      '/dashboard': '',
      '/onboarding': '',
      '/customers/details?id=1': 'inventory/organizations',
      '/devices': 'inventory/devices',
      '/devicesx': '',
      '/software': 'inventory/software',
      '/software/actions': 'inventory/software',
      '/software/vulnerabilities': 'inventory/software',
      '/software/vulnerability?id=CVE-1': 'inventory/software',
      '/cloud-tenant-management/details?id=1': 'inventory/integrations',
      '/tickets/dialog?id=1': 'service-desk/tickets',
      '/worktime': 'service-desk/worktime',
      '/scripts': 'automation/scripts',
      '/scripts/details?id=1': 'automation/scripts',
      '/scripts/schedules': 'automation/schedules',
      '/scripts/schedules/details?id=1': 'automation/schedules',
      '/monitoring': 'automation/policies',
      '/monitoring?tab=policies': 'automation/policies',
      '/monitoring?tab=queries': 'automation/queries',
      '/monitoring/policy?id=1': 'automation/policies',
      '/monitoring/query?id=1': 'automation/queries',
      '/monitoring/checks': 'monitor/checks',
      '/monitoring/check?id=resource-win-disk-low': 'monitor/checks',
      '/incidents': 'monitor/incidents',
      '/logs-page': 'monitor/logs',
      '/log-details?id=1': 'monitor/logs',
      '/knowledge-base': 'knowledge-base',
      // Help Center and Settings are account-menu entries in this shell, not rows.
      '/help-center/knowledge-base': '',
      '/settings/billing-usage': '',
      '/notifications': '',
    });
  });

  it('is empty in the auth-only app mode', () => {
    setAppMode('saas-shared');
    expect(getGroupedNavigationItems(ALL_ON, ALL_UNREAD)).toEqual([]);
  });
});

describe('sectioned navigation (Manhattan v2 shell)', () => {
  it('lists the six sections, Mingo first, and the bottom three, with their names', () => {
    setAppMode('saas-tenant');
    const items = getSectionedNavigationItems(ALL_ON);
    expect(items.map(item => [item.id, item.label, (item.children ?? []).map(child => child.label)])).toEqual([
      ['mingo', 'Mingo', ['Memory', 'Customization', 'Settings']],
      ['service-desk', 'Service Desk', ['Tickets', 'Worktime']],
      ['monitoring', 'Monitoring', ['Incidents', 'Checks', 'Logs']],
      ['assets', 'Assets', ['Devices', 'Software']],
      ['directory', 'Directory', ['Customers', 'Users', 'Cloud Tenants']],
      ['automation', 'Automation', ['Scripts', 'Scheduled Scripts', 'Policies', 'MDM Profiles', 'Queries']],
      ['knowledge-base', 'Knowledge Base', []],
      ['help-center', 'Help Center', []],
      ['settings', 'Settings', []],
    ]);
    expect(items.filter(item => item.section === 'secondary').map(item => item.id)).toEqual([
      'knowledge-base',
      'help-center',
      'settings',
    ]);
  });

  it('draws the Figma icons (nav/dashboard-sidebar, node 4668:14767)', () => {
    setAppMode('saas-tenant');
    const iconOf = (item: NavigationSidebarItem) => {
      const icon = item.icon as ReactElement<{ size?: number }>;
      return `${(icon.type as { name?: string }).name}@${icon.props.size}`;
    };
    const items = getSectionedNavigationItems(ALL_ON);
    expect(items.map(item => [item.id, iconOf(item), (item.children ?? []).map(iconOf)])).toEqual([
      // The prototype's (design doc #101): Mingo's mark, the brain, the palette, the sliders.
      ['mingo', 'MingoIcon@20', ['BrainIcon@20', 'ColorPaletteIcon@20', 'SlidersIcon@20']],
      ['service-desk', 'HeadsetIcon@20', ['TagIcon@20', 'ClockHistoryIcon@20']],
      ['monitoring', 'ActivityIcon@20', ['AlertTriangleIcon@20', 'ListCheckIcon@20', 'ClipboardListIcon@20']],
      ['assets', 'LayersIcon@20', ['MonitorIcon@20', 'Parcel02Icon@20']],
      ['directory', 'AddressBookIcon@20', ['IdCardIcon@20', 'UsersIcon@20', 'CloudIcon@20']],
      [
        'automation',
        'RouteIcon@20',
        [
          'BracketCurlyIcon@20',
          'TimerIcon@20',
          'FolderShieldIcon@20',
          'Settings02Icon@20',
          'BracketCurlyEllipsisVrIcon@20',
        ],
      ],
      ['knowledge-base', 'BookBookmarkIcon@20', []],
      ['help-center', 'QuestionCircleIcon@20', []],
      ['settings', 'Settings02Icon@20', []],
    ]);
  });

  it("keeps Cloud Tenants' cloud icon to itself: the other shells still draw the coding fork", () => {
    setAppMode('saas-tenant');
    const grouped = getGroupedNavigationItems(ALL_ON).flatMap(item => [item, ...(item.children ?? [])]);
    const integrations = grouped.find(item => item.id === 'integrations');
    expect((integrations?.icon as ReactElement).type).toBe(
      (getNavigationItems('/', ALL_ON).find(item => item.id === 'integrations')?.icon as ReactElement).type,
    );
    expect(((integrations?.icon as ReactElement).type as { name?: string }).name).toBe('CodingForkIcon');
  });

  it('has no Dashboard and no Needs approval, and stamps Memory, Incidents, Checks and MDM Profiles Beta', () => {
    setAppMode('saas-tenant');
    const all = getSectionedNavigationItems(ALL_ON).flatMap(item => [item, ...(item.children ?? [])]);
    expect(all.map(item => item.id)).not.toContain('dashboard');
    expect(all.filter(item => item.badge).map(item => [item.id, item.badge])).toEqual([
      ['mingo-memory', 'Beta'],
      ['incidents', 'Beta'],
      ['checks', 'Beta'],
      ['profiles', 'Beta'],
    ]);
  });

  it('applies the same gates as the other shells', () => {
    setAppMode('saas-tenant');
    const off = getSectionedNavigationItems({
      insights: false,
      insightCheckSettings: false,
      windowsMdmProfiles: false,
      softwareManagement: false,
      tenantManagement: false,
      tenantManagementV2: false,
      mingoMemory: false,
    });
    const ids = off.flatMap(item => [item.id, ...(item.children ?? []).map(child => child.id)]);
    expect(ids).not.toContain('incidents');
    expect(ids).not.toContain('checks');
    expect(ids).not.toContain('software');
    expect(ids).not.toContain('integrations');
    expect(ids).not.toContain('users');
    expect(ids).toContain('devices');
  });

  it('draws its placeholder in the loaded shape: each section with every flag on, and the bottom three', () => {
    setAppMode('saas-tenant');
    const loaded = getSectionedNavigationItems(ALL_ON);
    const rows = sectionedNavigationLoadingRows();
    expect(rows.sections).toEqual(
      loaded.filter(item => item.children).map(item => ({ id: item.id, rows: item.children?.length ?? 0 })),
    );
    expect(rows.sections.map(section => section.rows)).toEqual([3, 2, 3, 2, 3, 5]);
    expect(rows.secondary).toBe(loaded.filter(item => item.section === 'secondary').length);
  });

  // CU-17tkuw6h6en: an entry is lit on its page whatever the page's query (its tab, its edit form).
  it("lights Mingo's Memory, Customization and Settings on their pages, on any tab and in the edit form", () => {
    setAppMode('saas-tenant');
    const items = getSectionedNavigationItems(ALL_ON);
    const activeAt = (currentPath: string) => {
      const { activeId, groupId } = resolveNavigationActive(items, { currentPath, includeChildren: true });
      return groupId ? `${groupId}/${activeId}` : (activeId ?? '');
    };
    expect(
      Object.fromEntries(
        [
          routes.mingo.customization(),
          `${routes.mingo.customization()}/`,
          routes.mingo.customization({ tab: 'fae' }),
          routes.mingo.customization({ tab: 'fae', edit: true }),
          routes.mingo.customization({ edit: true }),
          routes.mingo.settings(),
          routes.mingo.settings({ edit: true }),
          routes.mingo.home,
          routes.mingo.chat('d-1'),
          routes.mingo.memory(),
          routes.mingo.memory({ tab: 'notes', entry: 'e-1' }),
          routes.mingo.archive,
          routes.settings.root(),
        ].map(path => [path, activeAt(path)]),
      ),
    ).toEqual({
      '/mingo/customization': 'mingo/mingo-customization',
      '/mingo/customization/': 'mingo/mingo-customization',
      '/mingo/customization?tab=fae': 'mingo/mingo-customization',
      '/mingo/customization?tab=fae&edit=true': 'mingo/mingo-customization',
      '/mingo/customization?edit=true': 'mingo/mingo-customization',
      '/mingo/settings': 'mingo/mingo-settings',
      '/mingo/settings?edit=true': 'mingo/mingo-settings',
      '/mingo/memory': 'mingo/mingo-memory',
      '/mingo/memory?tab=notes&entry=e-1': 'mingo/mingo-memory',
      // Start Work, a chat and the archive are no entry of the section; the workspace's Settings stays its own.
      '/mingo': '',
      '/mingo/chat?id=d-1': '',
      '/mingo/archive': '',
      '/settings': 'settings',
    });
  });

  it('shows Memory only on the SaaS tenant with its flag on; the two settings pages stay without it', () => {
    const mingoSection = (flags: NavigationFlags) =>
      getSectionedNavigationItems(flags)
        .find(item => item.id === 'mingo')
        ?.children?.map(child => child.id);

    setAppMode('saas-tenant');
    expect(mingoSection(ALL_ON)).toEqual(['mingo-memory', 'mingo-customization', 'mingo-settings']);
    expect(mingoSection({ ...ALL_ON, mingoMemory: false })).toEqual(['mingo-customization', 'mingo-settings']);

    setAppMode('oss-tenant');
    expect(mingoSection(ALL_ON)).toBeUndefined();
  });

  it('has no Mingo section for an OSS tenant, loaded or loading: its pages are a SaaS tenant’s', () => {
    setAppMode('oss-tenant');
    const ids = getSectionedNavigationItems(ALL_ON).flatMap(item => [item.id, ...(item.children ?? []).map(c => c.id)]);
    expect(ids).not.toContain('mingo');
    expect(ids).not.toContain('mingo-memory');
    expect(ids).not.toContain('mingo-customization');
    expect(ids).not.toContain('mingo-settings');
    // The placeholder keeps the loaded shape: no empty Mingo section either.
    const loaded = getSectionedNavigationItems(ALL_ON).filter(item => item.children);
    const rows = sectionedNavigationLoadingRows();
    expect(rows.sections).toEqual(loaded.map(item => ({ id: item.id, rows: item.children?.length ?? 0 })));
    expect(rows.primary).toBe(loaded.length);
  });

  it("keeps Mingo's pages out of the classic and the grouped sidebars", () => {
    for (const mode of ['oss-tenant', 'saas-tenant'] as const) {
      setAppMode(mode);
      const flat = getNavigationItems(routes.mingo.customization(), ALL_ON).map(item => item.id);
      const grouped = getGroupedNavigationItems(ALL_ON).flatMap(item => [
        item.id,
        ...(item.children ?? []).map(child => child.id),
      ]);
      for (const ids of [flat, grouped]) {
        expect(
          ids.filter(id => id.startsWith('mingo')),
          mode,
        ).toEqual([]);
      }
    }
  });

  it("Directory's Users is the directory users page; Settings → Employees lights Settings", () => {
    setAppMode('saas-tenant');
    const items = getSectionedNavigationItems(ALL_ON);
    expect(resolveNavigationActive(items, { currentPath: '/users', includeChildren: true }).activeId).toBe('users');
    expect(resolveNavigationActive(items, { currentPath: '/settings/employees', includeChildren: true }).activeId).toBe(
      'settings',
    );
  });
});

/**
 * RBAC (CU-17tkuw6b73x): with roles on, an entry the person has no View on is left out of every sidebar; with roles off
 * (`permissions` absent) every entry shows as before. Dashboard, Logs, Help Center and Settings need no permission.
 */
describe('navigation by permission', () => {
  /** The entries, not the groups or sections that hold them. */
  const ids = (items: NavigationSidebarItem[]) =>
    items.flatMap(item => (item.children ? item.children.map(child => child.id) : [item.id]));
  const every = (flags: NavigationFlags) => [
    ...ids(getNavigationItems('/', flags)),
    ...ids(getGroupedNavigationItems(flags)),
    ...ids(getSectionedNavigationItems(flags)),
  ];

  it('leaves out each entry whose View the person lacks, in all three sidebars', () => {
    setAppMode('saas-tenant');
    const allowed = every({ ...ALL_ON, permissions: new Set(['TICKETS_VIEW', 'KNOWLEDGE_BASE_VIEW']) });
    expect(allowed).toEqual(expect.arrayContaining(['tickets', 'knowledge-base', 'logs', 'settings', 'dashboard']));
    for (const hidden of [
      'incidents',
      'organizations',
      'devices',
      'scripts',
      'schedules',
      'monitoring',
      'policies',
      'queries',
      'profiles',
      'checks',
      'software',
      'users',
      'worktime',
      'integrations',
      'mingo-memory',
      'mingo-customization',
      'mingo-settings',
    ]) {
      expect(allowed).not.toContain(hidden);
    }
  });

  it('names the permission each entry needs', () => {
    setAppMode('saas-tenant');
    const shownWith = (permission: string) =>
      new Set(every({ ...ALL_ON, permissions: new Set([permission]) })).difference(
        new Set(every({ ...ALL_ON, permissions: new Set() })),
      );
    expect([...shownWith('DEVICES_VIEW')].sort()).toEqual(['devices', 'profiles']);
    expect([...shownWith('MONITORING_VIEW')].sort()).toEqual(['checks', 'monitoring', 'policies', 'queries']);
    expect([...shownWith('SCRIPT_LIBRARY_VIEW')]).toEqual(['scripts']);
    expect([...shownWith('SCRIPT_RUNS_VIEW')]).toEqual(['schedules']);
    expect([...shownWith('CLOUD_TENANTS_VIEW')]).toEqual(['integrations']);
    // The directory's users are the customers' people, which the backend reads under Customers.
    expect([...shownWith('CUSTOMERS_VIEW')].sort()).toEqual(['organizations', 'users']);
    expect([...shownWith('INCIDENTS_VIEW')]).toEqual(['incidents']);
    expect([...shownWith('SOFTWARE_VIEW')]).toEqual(['software']);
    expect([...shownWith('TIME_ENTRIES_VIEW')]).toEqual(['worktime']);
    expect([...shownWith('MINGO_VIEW')]).toEqual(['mingo-memory']);
    expect([...shownWith('SETTINGS_VIEW')].sort()).toEqual(['mingo-customization', 'mingo-settings']);
  });

  it('names the permission its page asks for', () => {
    setAppMode('saas-tenant');
    const pages = (permissions: ReadonlySet<string>) =>
      [
        ...getNavigationItems('/', { ...ALL_ON, permissions }),
        ...getGroupedNavigationItems({ ...ALL_ON, permissions }),
        ...getSectionedNavigationItems({ ...ALL_ON, permissions }),
      ].flatMap(item => (item.children ?? [item]).flatMap(({ path }) => path ?? []));
    const open = new Set(pages(new Set()));
    const checked = new Set<string>();
    for (const area of ACCESS_AREAS) {
      const view = `${area}_VIEW`;
      for (const path of new Set(pages(new Set([view])))) {
        // Monitoring's page gates each of its tabs itself (`monitoring/page-access.test.tsx`).
        if (open.has(path) || path.split('?')[0] === routes.monitoring.root()) continue;
        expect([path, areaOfPage(path)]).toEqual([path, view]);
        checked.add(path);
      }
    }
    expect(checked.size).toBeGreaterThan(12);
  });

  it('has no Mingo section without View on Settings: both of its pages read the settings', () => {
    setAppMode('saas-tenant');
    const sections = (permissions: string[]) =>
      getSectionedNavigationItems({ ...ALL_ON, permissions: new Set(permissions) }).map(item => item.label);
    expect(sections(['TICKETS_VIEW'])).not.toContain('Mingo');
    expect(sections(['TICKETS_VIEW', 'SETTINGS_VIEW'])).toContain('Mingo');
  });

  it('drops a group none of whose children are left', () => {
    setAppMode('saas-tenant');
    expect(outline(getGroupedNavigationItems({ ...ALL_ON, permissions: new Set(['TICKETS_VIEW']) }))).toEqual([
      'service-desk: tickets',
      'monitor: logs',
    ]);
  });

  it('leaves out Policies and Queries for a role outside the Owner and Admins, which Fleet refuses whatever it holds', () => {
    setAppMode('saas-tenant');
    const views = new Set(['MONITORING_VIEW', 'DEVICES_VIEW']);
    const notAdmin = every({ ...ALL_ON, permissions: views, adminRole: false });
    expect(notAdmin).toEqual(expect.arrayContaining(['monitoring', 'checks', 'profiles']));
    expect(notAdmin).not.toContain('policies');
    expect(notAdmin).not.toContain('queries');
    // Unknown (the role not answered yet) and an Owner or Admin keep them.
    expect(every({ ...ALL_ON, permissions: views, adminRole: true })).toEqual(every({ ...ALL_ON, permissions: views }));
  });

  it('shows every entry with roles off, as before', () => {
    setAppMode('saas-tenant');
    expect(every({ ...ALL_ON })).toEqual(every(ALL_ON));
    expect(outline(getGroupedNavigationItems(ALL_ON))).toContain('knowledge-base');
  });
});
