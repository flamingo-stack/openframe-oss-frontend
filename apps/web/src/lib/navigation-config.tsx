import {
  ActivityIcon,
  AddressBookIcon,
  AlertTriangleIcon,
  BookBookmarkIcon,
  BracketCurlyEllipsisVrIcon,
  BracketCurlyIcon,
  BrainIcon,
  ChartDonutIcon,
  ClipboardListIcon,
  ClockHistoryIcon,
  CloudIcon,
  CodingForkIcon,
  ColorPaletteIcon,
  CompassIcon,
  FolderShieldIcon,
  HeadsetIcon,
  IdCardIcon,
  LaptopMobileIcon,
  LayersIcon,
  ListCheckIcon,
  MingoIcon,
  MonitorIcon,
  Parcel02Icon,
  QuestionCircleIcon,
  RadarIcon,
  RouteIcon,
  Settings02Icon,
  SlidersIcon,
  TagIcon,
  TimerIcon,
  UsersIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { resolveNavigationActive } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import type {
  NavigationSidebarItem,
  NavigationSidebarMatch,
} from '@flamingo-stack/openframe-frontend-core/types/navigation';
import type { ComponentType } from 'react';
import type { UnreadCountsByCategory } from '@/app/components/notifications/unread-counts-hydrator';
import { NotificationCategory } from '@/generated/schema-enums';
import type { Permission } from './access';
import { isAuthOnlyMode, isSaasTenantMode } from './app-mode';
import { routes } from './routes';

/**
 * The stamp on a module that is shipped but still behind its flag. The core sidebar
 * draws it after the label as the warning `Tag` (the chip Settings stamps "Beta"
 * with), as the bare word under the glyph in the minimized rail, and after the
 * label on the mobile burger card; the row's accessible name becomes
 * "Software (Beta)". Cased as read — the surfaces upper-case it.
 */
const BETA_BADGE = 'Beta';

/** Onboarding chrome state used to conditionally show the "Onboarding" tab + badge. */
export interface OnboardingNavState {
  /** User "Get Started" is in progress (not completed / skipped). */
  inProgress: boolean;
  /** Outstanding step count, shown as the badge. */
  remaining: number;
}

/**
 * The flags the sidebar's shape depends on.
 *
 * Passed in rather than read here on purpose: this runs inside the shell's
 * `useMemo`, and the caller reads them through `useFeatureFlag` so the memo
 * recomputes if a value changes.
 *
 * Plain booleans, and the reason that is safe lives one level up: while the flags are
 * unanswered the shell passes `loading` to the core sidebar, which draws placeholder
 * rows and ignores `items` entirely. So these values are only ever LOOKED AT once
 * they are real.
 *
 * That matters because `false` here is indistinguishable from "not answered yet".
 * Every entry is gated in the "on shows it" direction, so a guessed `false` renders
 * fewer rows rather than rows the tenant has no right to — but only the `loading`
 * wiring in `app-layout.tsx` keeps that window from ever being looked at. If it is
 * removed, or an "on HIDES it" flag is ever added here, this type has to go back to
 * three states.
 */
export interface NavigationFlags {
  insights: boolean;
  /** `insight-check-settings`: Monitoring → Checks. */
  insightCheckSettings: boolean;
  windowsMdmProfiles: boolean;
  softwareManagement: boolean;
  tenantManagement: boolean;
  tenantManagementV2: boolean;
  /** `ai-mingo-conversation-memory-management`: Mingo → Memory. */
  mingoMemory: boolean;
  /**
   * RBAC (CU-17tkuw6b73x): the permissions `/api/me` lists, with roles on. Absent with roles off, where every entry
   * shows as before. An entry with a `view` shows only when its permission is here. The same "fewer rows, never more"
   * direction as the flags: while `/me` and the roles flag are unanswered the shell draws its placeholder
   * (`chromeLoading` in `app-layout.tsx`), so the absent value is not looked at then.
   */
  permissions?: ReadonlySet<string>;
  /**
   * RBAC: whether the person holds the Owner or Admin role (`useAdminRoleGate`), with roles on; absent with roles off.
   * An entry marked `adminRole` shows only when this is not false.
   */
  adminRole?: boolean;
}

// --------------------------------------------------------------------------
// The module table — every page the sidebar can lead to, described once
// --------------------------------------------------------------------------

/** What an entry needs to exist. Every gate shows the entry when it holds, never hides one. */
type NavGate = 'saas-tenant' | keyof NavigationFlags;

interface NavModule {
  label: string;
  /** The label in the grouped (Mingo-first) sidebar, where the Figma names differ. */
  groupedLabel?: string;
  /** The label in the sectioned (Manhattan v2) navigation, where the Figma names differ. */
  sectionedLabel?: string;
  icon: ComponentType<{ size?: number }>;
  /** The icon in the sectioned (Manhattan v2) navigation, where the Figma icon differs. */
  sectionedIcon?: ComponentType<{ size?: number }>;
  /** Where the entry leads. */
  path: string;
  /**
   * The pathname prefixes of the module's pages. The flat sidebar marks the entry
   * active on `pathname.startsWith(prefix)`, exactly as it always has; the grouped
   * one hands them to the core sidebar as segment-prefix rules (its `match`).
   */
  prefixes: readonly string[];
  /** Grouped only: the active rule when a prefix cannot say it (a `?tab=` view). */
  match?: NavigationSidebarMatch;
  gates?: readonly NavGate[];
  /**
   * RBAC: the View the entry needs (`NavigationFlags.permissions`); its pages show an access message without it
   * (`AreaGate`). The permission the backend checks on the page's own query.
   */
  view?: Permission;
  /**
   * RBAC: the entry's pages read through a gateway proxy the backend opens only to the Owner and Admins, whatever the
   * permissions (Fleet's Policies and Queries, `/tools/**`): it shows only when `NavigationFlags.adminRole` is not false.
   */
  adminRole?: true;
  /** The unread-notification category counted on the entry. */
  category?: NotificationCategory;
  /** Shipped, still behind its flag: the "Beta" stamp. */
  beta?: boolean;
}

/**
 * The ONE table both sidebars are built from: label, icon, route, active rule,
 * gates, badge category and Beta stamp per module. The classic sidebar
 * ({@link getNavigationItems}) lists some of them flat; the Mingo-first one
 * ({@link getGroupedNavigationItems}) arranges them in the Figma groups. A gate or a
 * badge changed here changes both.
 */
const NAV_MODULES = {
  onboarding: { label: 'Onboarding', icon: CompassIcon, path: routes.onboarding, prefixes: ['/onboarding'] },
  dashboard: {
    label: 'Dashboard',
    icon: ChartDonutIcon,
    path: routes.dashboard,
    prefixes: ['/dashboard'],
    category: NotificationCategory.DASHBOARD,
  },
  // saas-tenant only — the insights API lives in saas-api.
  incidents: {
    label: 'Incidents',
    icon: AlertTriangleIcon,
    path: routes.incidents.list,
    prefixes: ['/incidents'],
    gates: ['saas-tenant', 'insights'],
    category: NotificationCategory.INSIGHTS,
    beta: true,
    view: 'INCIDENTS_VIEW',
  },
  // The route was renamed from `/organizations`; the id (and the badge key) was not.
  organizations: {
    label: 'Customers',
    icon: IdCardIcon,
    path: routes.customers.list(),
    prefixes: ['/customers'],
    category: NotificationCategory.CUSTOMERS,
    view: 'CUSTOMERS_VIEW',
  },
  devices: {
    label: 'Devices',
    icon: MonitorIcon,
    path: routes.devices.list,
    prefixes: ['/devices'],
    category: NotificationCategory.DEVICES,
    view: 'DEVICES_VIEW',
  },
  scripts: {
    label: 'Scripts',
    icon: BracketCurlyIcon,
    path: routes.scripts.list,
    prefixes: ['/scripts'],
    category: NotificationCategory.SCRIPTS,
    view: 'SCRIPT_LIBRARY_VIEW',
  },
  schedules: {
    label: 'Schedules',
    icon: TimerIcon,
    path: routes.scripts.schedules.list,
    prefixes: ['/scripts/schedules'],
    view: 'SCRIPT_RUNS_VIEW',
  },
  monitoring: {
    label: 'Monitoring',
    icon: RadarIcon,
    path: routes.monitoring.root(),
    prefixes: ['/monitoring'],
    category: NotificationCategory.MONITORING,
    view: 'MONITORING_VIEW',
  },
  // The `/monitoring` tabs. No `tab` is the policies tab (the page's default).
  policies: {
    label: 'Policies',
    icon: FolderShieldIcon,
    path: routes.monitoring.root({ tab: 'policies' }),
    prefixes: ['/monitoring/policy'],
    match: [{ path: '/monitoring', exact: true, query: { tab: ['policies', null] } }, '/monitoring/policy'],
    category: NotificationCategory.MONITORING,
    view: 'MONITORING_VIEW',
    adminRole: true,
  },
  queries: {
    label: 'Queries',
    icon: BracketCurlyEllipsisVrIcon,
    path: routes.monitoring.root({ tab: 'queries' }),
    prefixes: ['/monitoring/query'],
    match: [{ path: '/monitoring', exact: true, query: { tab: ['queries'] } }, '/monitoring/query'],
    view: 'MONITORING_VIEW',
    adminRole: true,
  },
  profiles: {
    label: 'Configuration Profiles',
    icon: Settings02Icon,
    path: routes.monitoring.profiles,
    prefixes: ['/monitoring/profiles'],
    match: [{ path: '/monitoring', exact: true, query: { tab: ['profiles'] } }, '/monitoring/profiles'],
    gates: ['saas-tenant', 'windowsMdmProfiles'],
    view: 'DEVICES_VIEW',
  },
  // The built-in health checks and a check's page. saas-tenant only, beside Incidents: the checks raise them.
  checks: {
    label: 'Checks',
    icon: ListCheckIcon,
    path: routes.monitoring.checks,
    prefixes: ['/monitoring/checks', '/monitoring/check'],
    gates: ['saas-tenant', 'insights', 'insightCheckSettings'],
    view: 'MONITORING_VIEW',
  },
  // The Software module — behind `software-management`, like its routes. Its tabs
  // (Software Actions, Vulnerabilities) and their detail pages are pages under
  // `/software`, not rows of their own: the prefix marks Software active on them.
  software: {
    label: 'Software',
    icon: Parcel02Icon,
    path: routes.software.list,
    prefixes: ['/software'],
    gates: ['softwareManagement'],
    category: NotificationCategory.SOFTWARE,
    beta: true,
    view: 'SOFTWARE_VIEW',
  },
  // The users of every connected directory: Tenant Management Phase 2, so behind both of its flags. They are the
  // customers' people, which the backend reads under Customers, not Cloud tenants.
  users: {
    label: 'Users',
    icon: UsersIcon,
    path: routes.users.list,
    prefixes: ['/users'],
    gates: ['tenantManagement', 'tenantManagementV2'],
    beta: true,
    view: 'CUSTOMERS_VIEW',
  },
  logs: {
    label: 'Logs',
    icon: ClipboardListIcon,
    path: routes.logs.page,
    prefixes: ['/logs-page', '/log-details'],
    category: NotificationCategory.LOGS,
  },
  tickets: {
    label: 'Tickets',
    icon: TagIcon,
    path: routes.tickets.list,
    prefixes: ['/tickets'],
    gates: ['saas-tenant'],
    category: NotificationCategory.TICKETS,
    view: 'TICKETS_VIEW',
  },
  worktime: {
    label: 'Worktime',
    icon: ClockHistoryIcon,
    path: routes.worktime,
    prefixes: ['/worktime'],
    view: 'TIME_ENTRIES_VIEW',
  },
  // Cloud Tenant Management — behind `tenant-management`, like its routes.
  integrations: {
    label: 'Integrations',
    groupedLabel: 'Cloud tenants',
    sectionedLabel: 'Cloud Tenants',
    icon: CodingForkIcon,
    sectionedIcon: CloudIcon,
    path: routes.cloudTenantManagement.list,
    prefixes: ['/cloud-tenant-management'],
    gates: ['tenantManagement'],
    beta: true,
    view: 'CLOUD_TENANTS_VIEW',
  },
  'knowledge-base': {
    label: 'Knowledge Base',
    icon: BookBookmarkIcon,
    path: routes.knowledgeBase.list,
    prefixes: ['/knowledge-base'],
    view: 'KNOWLEDGE_BASE_VIEW',
  },
  'help-center': {
    label: 'Help Center',
    icon: QuestionCircleIcon,
    path: routes.helpCenter.root,
    prefixes: ['/help-center'],
  },
  settings: { label: 'Settings', icon: Settings02Icon, path: routes.settings.root(), prefixes: ['/settings'] },
  // What Mingo keeps between chats (CU-17tkuw674by). saas-tenant only and behind its flag, like the page; drawn in the
  // sectioned navigation's Mingo section alone, as the two settings pages below are.
  'mingo-memory': {
    label: 'Memory',
    icon: BrainIcon,
    path: routes.mingo.memory(),
    prefixes: ['/mingo/memory'],
    gates: ['saas-tenant', 'mingoMemory'],
    view: 'MINGO_VIEW',
  },
  // Mingo's own settings pages (CU-17tkuw6h6en), the Settings card's AI tabs before: how Mingo and Fae look and answer,
  // and Fae's guardrails. saas-tenant only, like the pages; drawn in the sectioned navigation's Mingo section alone.
  'mingo-customization': {
    label: 'Customization',
    icon: ColorPaletteIcon,
    path: routes.mingo.customization(),
    prefixes: ['/mingo/customization'],
    gates: ['saas-tenant'],
    view: 'SETTINGS_VIEW',
  },
  'mingo-settings': {
    label: 'Settings',
    icon: SlidersIcon,
    path: routes.mingo.settings(),
    prefixes: ['/mingo/settings'],
    gates: ['saas-tenant'],
    view: 'SETTINGS_VIEW',
  },
} as const satisfies Record<string, NavModule>;

export type NavModuleId = keyof typeof NAV_MODULES;

/** A module's name as the Mingo-first (grouped) sidebar shows it. */
export function navModuleLabel(id: NavModuleId): string {
  const entry: NavModule = NAV_MODULES[id];
  return entry.groupedLabel ?? entry.label;
}

/** A module's name as the classic (OSS) sidebar shows it: the first crumb of an OSS page's crumb row. */
export function navModuleFlatLabel(id: NavModuleId): string {
  const entry: NavModule = NAV_MODULES[id];
  return entry.label;
}

/** Where a module's entry leads: its list, the first crumb of its pages' breadcrumbs. */
export function navModulePath(id: NavModuleId): string {
  const entry: NavModule = NAV_MODULES[id];
  return entry.path;
}

/** A module's sidebar icon. */
export function navModuleIcon(id: NavModuleId): ComponentType<{ size?: number }> {
  const entry: NavModule = NAV_MODULES[id];
  return entry.icon;
}

/** The module a page belongs to by its longest prefix, e.g. `/scripts/new` → Scripts. */
export function navModuleOf(pathname: string): NavModuleId | null {
  let found: NavModuleId | null = null;
  let length = 0;
  for (const [id, entry] of Object.entries(NAV_MODULES) as Array<[NavModuleId, NavModule]>) {
    for (const prefix of entry.prefixes) {
      const matches = pathname === prefix || pathname.startsWith(`${prefix}/`);
      if (matches && prefix.length > length) {
        found = id;
        length = prefix.length;
      }
    }
  }
  return found;
}

/** Every module as the core sidebar's resolver reads an entry: its active rule, `match` or else its prefixes. */
const NAV_MODULE_MATCHES: readonly NavigationSidebarItem[] = (
  Object.entries(NAV_MODULES) as Array<[NavModuleId, NavModule]>
).map(([id, entry]) => ({ id, label: entry.label, icon: null, match: entry.match ?? entry.prefixes }));

/**
 * The module a page belongs to with its query too, resolved by the core sidebar's own rules (`resolveNavigationActive`):
 * a `?tab=` view goes to the entry whose `match` claims it (`/monitoring?tab=queries` → Queries, `/monitoring` with no
 * tab → Policies, the page's default), any other page to its most specific prefix. The page header's first crumb, so a
 * list and its pages carry the same one (CU-17tkuw6egng).
 */
export function navModuleAt(pathname: string, search: string): NavModuleId | null {
  const { activeId } = resolveNavigationActive(NAV_MODULE_MATCHES, {
    currentPath: search ? `${pathname}?${search}` : pathname,
  });
  return activeId as NavModuleId | null;
}

/**
 * Categories the classic sidebar never counted. SOFTWARE was never wired to a row
 * there; the grouped sidebar counts it on Software. Kept out of the flat rows so the
 * classic shell does not change under the Mingo-first one.
 */
const GROUPED_ONLY_CATEGORIES: ReadonlySet<NotificationCategory> = new Set([NotificationCategory.SOFTWARE]);

/** The classic sidebar: the modules in its order, then the bottom block. */
const FLAT_LAYOUT = {
  primary: [
    'dashboard',
    // Right under Dashboard (Figma): the current incidents are the first thing a
    // technician looks at.
    'incidents',
    'organizations',
    'devices',
    'scripts',
    'monitoring',
    'software',
    // Figma: after Software.
    'users',
    'logs',
    'tickets',
    'worktime',
    // Integrations (Figma: the last primary item).
    'integrations',
  ],
  secondary: ['knowledge-base', 'help-center', 'settings'],
} as const satisfies Record<'primary' | 'secondary', readonly NavModuleId[]>;

interface NavGroup {
  id: string;
  label: string;
  icon: ComponentType<{ size?: number }>;
  children: readonly NavModuleId[];
}

/**
 * The Mingo-first sidebar (Figma `navigation-sidebar`, node 3741:24946): four groups,
 * then Knowledge Base as the last primary row. No Dashboard — it is one of the Mingo
 * rows above the tree (`MingoSidebarRows`) — and no bottom block: Help Center and Settings live in the account menu
 * (`MingoAccountPopover`), so the chat history below the tree gets the height (PLAN
 * §3.6, revised after the browser pass).
 */
const GROUPED_LAYOUT: { groups: readonly NavGroup[]; leaves: readonly NavModuleId[] } = {
  groups: [
    {
      id: 'inventory',
      label: 'Inventory',
      icon: LaptopMobileIcon,
      children: ['organizations', 'devices', 'software', 'users', 'integrations'],
    },
    { id: 'service-desk', label: 'Service Desk', icon: HeadsetIcon, children: ['tickets', 'worktime'] },
    {
      id: 'automation',
      label: 'Automation',
      icon: BracketCurlyIcon,
      children: ['scripts', 'schedules', 'policies', 'profiles', 'queries'],
    },
    { id: 'monitor', label: 'Monitor', icon: ActivityIcon, children: ['incidents', 'checks', 'logs'] },
  ],
  leaves: ['knowledge-base'],
};

/** Placeholder rows per section while the chrome loads, so the handoff moves nothing. */
export const NAVIGATION_LOADING_ROWS = {
  // 7 primary (Dashboard, Customers, Devices, Scripts, Monitoring, Logs, Tickets)
  // and 2 secondary (Knowledge Base, Settings).
  flat: { primary: 7, secondary: 2 },
  // The four groups and Knowledge Base; no bottom block.
  grouped: { primary: GROUPED_LAYOUT.groups.length + GROUPED_LAYOUT.leaves.length, secondary: 0 },
} as const;

function moduleShown(entry: NavModule, flags: NavigationFlags): boolean {
  if (entry.view && flags.permissions && !flags.permissions.has(entry.view)) return false;
  if (entry.adminRole && flags.adminRole === false) return false;
  return (entry.gates ?? []).every(gate => (gate === 'saas-tenant' ? isSaasTenantMode() : flags[gate]));
}

function unreadOf(
  entry: NavModule,
  unreadCounts: UnreadCountsByCategory | undefined,
  variant: 'flat' | 'grouped',
): number | undefined {
  const { category } = entry;
  if (!category || (variant === 'flat' && GROUPED_ONLY_CATEGORIES.has(category))) return undefined;
  return unreadCounts?.[category];
}

// --------------------------------------------------------------------------
// Flat — the classic shell
// --------------------------------------------------------------------------

function flatItem(
  id: NavModuleId,
  pathname: string,
  unreadCounts: UnreadCountsByCategory | undefined,
  section?: 'secondary',
): NavigationSidebarItem {
  const entry: NavModule = NAV_MODULES[id];
  const Icon = entry.icon;
  const item: NavigationSidebarItem = {
    id,
    label: navModuleFlatLabel(id),
    icon: <Icon size={24} />,
    path: entry.path,
    isActive: entry.prefixes.some(prefix => pathname.startsWith(prefix)),
    ...(entry.beta ? { badge: BETA_BADGE } : {}),
    ...(section ? { section } : {}),
  };
  const unreadCount = unreadOf(entry, unreadCounts, 'flat');
  return unreadCount ? { ...item, unreadCount } : item;
}

/** The classic shell's sidebar: one flat list, active state from `pathname`. */
export const getNavigationItems = (
  pathname: string,
  flags: NavigationFlags,
  unreadCounts?: UnreadCountsByCategory,
  onboarding?: OnboardingNavState,
): NavigationSidebarItem[] => {
  if (isAuthOnlyMode()) {
    return [];
  }

  const shown = (id: NavModuleId) => moduleShown(NAV_MODULES[id], flags);
  return [
    // Shown only while the user's Get Started onboarding is in progress. Sits at
    // the very top with a count badge of steps still outstanding.
    ...(onboarding?.inProgress
      ? [
          {
            id: 'onboarding',
            label: NAV_MODULES.onboarding.label,
            icon: <CompassIcon size={24} />,
            path: NAV_MODULES.onboarding.path,
            isActive: pathname.startsWith('/onboarding'),
            // Solid accent pill with the remaining-step count (matches Figma) — the
            // `unreadCount` slot, not `badge` (which is plain accent-colored text).
            unreadCount: onboarding.remaining,
          } satisfies NavigationSidebarItem,
        ]
      : []),
    ...FLAT_LAYOUT.primary.filter(shown).map(id => flatItem(id, pathname, unreadCounts)),
    ...FLAT_LAYOUT.secondary.filter(shown).map(id => flatItem(id, pathname, unreadCounts, 'secondary')),
  ];
};

// --------------------------------------------------------------------------
// Grouped — the Mingo-first shell
// --------------------------------------------------------------------------

function groupedLeaf(
  id: NavModuleId,
  unreadCounts: UnreadCountsByCategory | undefined,
  { iconSize }: { iconSize: 16 | 20 },
): NavigationSidebarItem {
  const entry: NavModule = NAV_MODULES[id];
  const Icon = entry.icon;
  const unreadCount = unreadOf(entry, unreadCounts, 'grouped');
  return {
    id,
    label: entry.groupedLabel ?? entry.label,
    icon: <Icon size={iconSize} />,
    path: entry.path,
    // No `isActive`: the core sidebar resolves the active entry from
    // `currentPath` through these rules, the most specific one winning
    // (`/scripts` vs `/scripts/schedules`, the two `/monitoring` tabs).
    match: entry.match ?? entry.prefixes,
    ...(entry.beta ? { badge: BETA_BADGE } : {}),
    ...(unreadCount ? { unreadCount } : {}),
  };
}

/**
 * The Mingo-first shell's sidebar (`NavigationSidebarConfig.variant: 'grouped'`): the
 * Figma groups with the classic sidebar's gates and badges. The active entry is the
 * core sidebar's to resolve from `currentPath` (each entry carries its `match`), so
 * nothing here reads the location.
 *
 * A parent carries the sum of its children's unread counts: a group is closed unless
 * it holds the current page, and its children's badges are not drawn while it is.
 */
export const getGroupedNavigationItems = (
  flags: NavigationFlags,
  unreadCounts?: UnreadCountsByCategory,
): NavigationSidebarItem[] => {
  if (isAuthOnlyMode()) {
    return [];
  }

  const shown = (id: NavModuleId) => moduleShown(NAV_MODULES[id], flags);
  const groups = GROUPED_LAYOUT.groups.flatMap((group): NavigationSidebarItem[] => {
    const children = group.children.filter(shown).map(id => groupedLeaf(id, unreadCounts, { iconSize: 16 }));
    if (children.length === 0) return [];
    const Icon = group.icon;
    const unreadCount = children.reduce((sum, child) => sum + (child.unreadCount ?? 0), 0);
    return [
      {
        id: group.id,
        label: group.label,
        icon: <Icon size={20} />,
        children,
        ...(unreadCount ? { unreadCount } : {}),
      },
    ];
  });

  // No Onboarding row: the Mingo-first shell has no Get Started tour.
  return [...groups, ...GROUPED_LAYOUT.leaves.filter(shown).map(id => groupedLeaf(id, unreadCounts, { iconSize: 20 }))];
};

// --------------------------------------------------------------------------
// Sectioned — the Manhattan v2 shell's right navigation
// --------------------------------------------------------------------------

/**
 * The right navigation of the three-column shell: six sections — Mingo (Memory, Customization, Settings),
 * Service Desk (Tickets, Worktime), Monitoring (Incidents, Checks,
 * Logs), Assets (Devices, Software), Directory (Customers,
 * Users, Cloud Tenants), Automation (Scripts, Scheduled Scripts, Policies, Queries) — then
 * Knowledge Base, Help Center and Settings at the bottom. No Dashboard (Start Work replaces it);
 * the Beta stamp only on `SECTIONED_BETA`. Gates and badges as everywhere else.
 */
const SECTIONED_LAYOUT: { groups: readonly NavGroup[]; secondary: readonly NavModuleId[] } = {
  groups: [
    // First (design doc #101, CU-17tkuw6h6en): what Mingo remembers, then Mingo's and Fae's settings, out from behind a
    // Settings card.
    {
      id: 'mingo',
      label: 'Mingo',
      icon: MingoIcon,
      children: ['mingo-memory', 'mingo-customization', 'mingo-settings'],
    },
    { id: 'service-desk', label: 'Service Desk', icon: HeadsetIcon, children: ['tickets', 'worktime'] },
    { id: 'monitoring', label: 'Monitoring', icon: ActivityIcon, children: ['incidents', 'checks', 'logs'] },
    { id: 'assets', label: 'Assets', icon: LayersIcon, children: ['devices', 'software'] },
    {
      id: 'directory',
      label: 'Directory',
      icon: AddressBookIcon,
      children: ['organizations', 'users', 'integrations'],
    },
    {
      id: 'automation',
      label: 'Automation',
      icon: RouteIcon,
      children: ['scripts', 'schedules', 'policies', 'profiles', 'queries'],
    },
  ],
  secondary: ['knowledge-base', 'help-center', 'settings'],
};

/** Every flag on: the placeholder's guess while the flags are unanswered (each gates in the "on shows it" direction). */
const ALL_FLAGS_ON: NavigationFlags = {
  insights: true,
  insightCheckSettings: true,
  windowsMdmProfiles: true,
  softwareManagement: true,
  tenantManagement: true,
  tenantManagementV2: true,
  mingoMemory: true,
};

/**
 * The sectioned navigation's placeholder: its sections as the loaded navigation draws them, each a
 * category row over the entries it shows with every flag on (the deployment's own gate is known
 * at first paint, the flags are not), and the bottom three. A section the user folded is drawn
 * folded by the core sidebar.
 */
export function sectionedNavigationLoadingRows() {
  const shown = (id: NavModuleId) => moduleShown(NAV_MODULES[id], ALL_FLAGS_ON);
  // A section with no entry is not drawn loaded (Mingo's, on an OSS tenant), so it is not drawn loading either.
  const sections = SECTIONED_LAYOUT.groups
    .map(group => ({ id: group.id, rows: group.children.filter(shown).length }))
    .filter(section => section.rows > 0);
  return {
    primary: sections.length,
    sections,
    secondary: SECTIONED_LAYOUT.secondary.filter(shown).length,
  };
}

/** The Figma names of the sectioned navigation, where they differ from the module's. */
const SECTIONED_LABELS: Partial<Record<NavModuleId, string>> = { schedules: 'Scheduled Scripts' };

/**
 * The entries the sectioned navigation stamps "Beta". Its own list, not each module's `beta`: the design draws no
 * stamp on the modules the older sidebars stamp (Incidents, Software, Users, Cloud Tenants).
 */
const SECTIONED_BETA: ReadonlySet<NavModuleId> = new Set(['mingo-memory', 'checks']);

/** A module's name as Manhattan v2's right navigation shows it (the page column's title too). */
export function navModuleSectionedLabel(id: NavModuleId): string {
  const entry: NavModule = NAV_MODULES[id];
  return SECTIONED_LABELS[id] ?? entry.sectionedLabel ?? entry.label;
}

function sectionedEntry(
  id: NavModuleId,
  unreadCounts: UnreadCountsByCategory | undefined,
  section?: 'secondary',
): NavigationSidebarItem {
  const entry: NavModule = NAV_MODULES[id];
  const Icon = entry.sectionedIcon ?? entry.icon;
  const unreadCount = unreadOf(entry, unreadCounts, 'grouped');
  return {
    id,
    label: navModuleSectionedLabel(id),
    icon: <Icon size={20} />,
    path: entry.path,
    match: entry.match ?? entry.prefixes,
    ...(SECTIONED_BETA.has(id) ? { badge: BETA_BADGE } : {}),
    ...(unreadCount ? { unreadCount } : {}),
    ...(section ? { section } : {}),
  };
}

/** The Manhattan v2 shell's navigation (`NavigationSidebarConfig.variant: 'sectioned'`). */
export const getSectionedNavigationItems = (
  flags: NavigationFlags,
  unreadCounts?: UnreadCountsByCategory,
): NavigationSidebarItem[] => {
  if (isAuthOnlyMode()) {
    return [];
  }
  const shown = (id: NavModuleId) => moduleShown(NAV_MODULES[id], flags);
  const sections = SECTIONED_LAYOUT.groups.flatMap((group): NavigationSidebarItem[] => {
    const children = group.children.filter(shown).map(id => sectionedEntry(id, unreadCounts));
    if (children.length === 0) return [];
    const Icon = group.icon;
    return [{ id: group.id, label: group.label, icon: <Icon size={20} />, children }];
  });
  return [
    ...sections,
    ...SECTIONED_LAYOUT.secondary.filter(shown).map(id => sectionedEntry(id, unreadCounts, 'secondary')),
  ];
};
