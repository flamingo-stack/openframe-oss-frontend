import {
  type AppColumnHeaderCrumbs,
  type ColumnCrumbs,
  type PageBreadcrumbParent,
  crumbClick,
} from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { SOFTWARE_SECTIONS } from '@/app/(app)/software/components/shared/software-sections';
import { withoutTrailingSlash } from '@/app/components/mingo-shell/mingo-dock-route';
import {
  navModuleAt,
  navModuleFlatLabel,
  navModuleOf,
  navModulePath,
  navModuleSectionedLabel,
} from '@/lib/navigation-config';
import { routes } from '@/lib/routes';

/** Opens a page as a new history entry (`router.push`). */
export type PushHref = (href: string) => void;

/**
 * The pages that connect to the device as they open. A crumb there goes back in history instead of adding an entry:
 * the browser's Back would otherwise open the page again and start a new session.
 */
const SESSION_PATHS: ReadonlySet<string> = new Set(
  [routes.devices.remoteShell(''), routes.devices.remoteDesktop(''), routes.devices.fileManager('')].map(
    href => href.split('?')[0],
  ),
);

/** A page's first crumb: its module (or its page outside the navigation), and where that leads. */
export interface PageSection {
  label: string;
  href: string;
  /** The crumb before it on the section's own page: Mingo's, on the pages of its section ("Mingo / Settings"). */
  group?: { label: string; href: string };
}

/**
 * The title of a page the navigation has no entry for (reached from Start Work, the chat
 * history's ⋯ or a notification). Path prefixes, compared as the sidebar's active checks are.
 */
const PAGES_OUTSIDE_NAV: ReadonlyArray<{ prefix: string; title: string }> = [
  { prefix: routes.mingo.archive, title: 'Chat Archive' },
  { prefix: routes.approvals, title: 'Needs approval' },
  { prefix: routes.notifications(), title: 'Notifications' },
];

/**
 * The pages of the navigation's Mingo section start their crumbs at Mingo ("Mingo / Memory"), as the section holds
 * them: "Settings" alone would read as the workspace's Settings. Whichever way the page is named (its module or its
 * title), by its path.
 */
const MINGO_GROUP = { label: 'Mingo', href: routes.mingo.home };
const PAGES_IN_A_GROUP: ReadonlyArray<{ prefix: string; group: PageSection['group'] }> = [
  { prefix: routes.mingo.memory(), group: MINGO_GROUP },
  { prefix: routes.mingo.customization(), group: MINGO_GROUP },
  { prefix: routes.mingo.settings(), group: MINGO_GROUP },
];

/** A crumb's plain click (`crumbClick`): the level's own, else its page as the user left it, after `onLeave`. */
function clickOf(
  level: PageBreadcrumbParent | PageSection,
  push: PushHref,
  { onLeave, recordParam }: Pick<ColumnCrumbs, 'onLeave' | 'recordParam'> = {},
) {
  const { onClick, shownAt }: Partial<PageBreadcrumbParent> = level;
  return crumbClick(level.href, {
    push,
    onLeave,
    onClick,
    recordParam,
    shownAt,
    leavesByHistory: path => SESSION_PATHS.has(path),
  });
}

/**
 * The first crumb of a page: its module (or its page outside the navigation), and where that leads. Named as the
 * shell's navigation names it. Manhattan v2's sectioned one reads the query too, as its sidebar does: a `?tab=` view
 * is its tab's module, so the Policies list is "Policies", as its pages are, not "Monitoring" (CU-17tkuw6egng). The
 * OSS shell's classic sidebar (`flat`) has no entry per tab, so there the path alone picks the module.
 */
export function sectionOf(
  pathname: string | null,
  search = '',
  navigation: 'sectioned' | 'flat' = 'sectioned',
): PageSection | null {
  if (!pathname) return null;
  const section = namedSectionOf(pathname, search, navigation);
  const group = PAGES_IN_A_GROUP.find(entry => pathname.startsWith(entry.prefix))?.group;
  return section && group ? { ...section, group } : section;
}

/** A page's section by name: its module as the shell's navigation names it, else its page outside the navigation. */
function namedSectionOf(pathname: string, search: string, navigation: 'sectioned' | 'flat'): PageSection | null {
  if (navigation === 'flat') {
    const flatId = navModuleOf(pathname);
    if (flatId) return { label: navModuleFlatLabel(flatId), href: navModulePath(flatId) };
  } else {
    const moduleId = navModuleAt(pathname, search);
    if (moduleId) return { label: navModuleSectionedLabel(moduleId), href: navModulePath(moduleId) };
  }
  const page = PAGES_OUTSIDE_NAV.find(entry => pathname.startsWith(entry.prefix));
  return page ? { label: page.title, href: page.prefix } : null;
}

/**
 * A module's other lists, beside its main page: an address of their own and no levels above them, as it has none. The navigation
 * has one entry per module, so it does not know them: Software's are its section switcher's (a new section is one here
 * too), the Devices module's one other list its Remote Sessions.
 */
const MODULE_LISTS: readonly string[] = [
  routes.devices.remoteSessions,
  ...Object.values(SOFTWARE_SECTIONS).map(section => section.href),
];

/**
 * A page under its section's lists, by its address alone: it will hand the header its title and levels.
 * The page does that from an effect (`PageTrailSlot`), after the server's HTML and the first paint of it: the header
 * draws the trail's start until then (`sectionTrailOf`), so nothing under it moves once the rest arrives.
 */
export function isBelowSection(pathname: string | null, section: PageSection | null): section is PageSection {
  if (!pathname || !section) return false;
  const path = withoutTrailingSlash(pathname);
  return path !== section.href.split('?')[0] && !MODULE_LISTS.includes(path);
}

/** The start of such a page's trail: its section, the link it stays in the whole one. */
export function sectionTrailOf(section: PageSection, push: PushHref): AppColumnHeaderCrumbs {
  return { parents: [{ ...section, onClick: clickOf(section, push) }] };
}

/** The levels above a page, its first crumb first, each with its click (`clickOf`). */
function levelsOf(section: PageSection | null, page: ColumnCrumbs, push: PushHref) {
  const first = page.section ?? section;
  const levels: ReadonlyArray<PageBreadcrumbParent | PageSection> = first ? [first, ...page.parents] : page.parents;
  return levels.map(level => ({ ...level, onClick: clickOf(level, push, page) }));
}

/**
 * The page header's breadcrumbs (CU-17tkuw6dnq7): a section's main page its section's name alone, after its
 * group's on the pages of Mingo's section ("Mingo / Settings"); a page under it, the section (or the one the page names
 * instead, CU-17tkuw6e71m), the levels the page passes
 * (`useColumnParents`), then its own title. Each crumb opens its page through `push` (the router's), as the user left
 * it when this page was opened over it (`crumbClick`); a level with its own click keeps it, after the page's `onLeave`.
 * Such a page with no title has its levels alone (CU-17tkuw6e71m), the last one still a link; `null` only when it has none.
 */
export function pageCrumbsOf(
  section: PageSection | null,
  page: ColumnCrumbs | null,
  push: PushHref,
): AppColumnHeaderCrumbs | null {
  if (!page) {
    const group = section?.group;
    return {
      parents: group ? [{ ...group, onClick: clickOf(group, push) }] : [],
      current: section?.label ?? '',
    };
  }
  const parents = levelsOf(section, page, push);
  if (!page.title && !page.titleLoading) return parents.length > 0 ? { parents } : null;
  return { parents, current: page.title ?? '', loading: page.titleLoading };
}

/**
 * The OSS shell's crumb row, above the page's own title (CU-17tkuw6e71m): the section, the
 * levels, then the page itself, as Manhattan v2's header draws them on a phone (`pageCrumbsOf`); a page without a
 * title, its levels alone. `null` for a section's main page, which has nothing above it.
 */
export function pageTrailOf(
  section: PageSection | null,
  page: ColumnCrumbs | null,
  push: PushHref,
): AppColumnHeaderCrumbs | null {
  return page ? pageCrumbsOf(section, page, push) : null;
}
