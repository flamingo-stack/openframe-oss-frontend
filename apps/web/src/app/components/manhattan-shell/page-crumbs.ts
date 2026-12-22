import type {
  AppColumnHeaderCrumbs,
  ColumnCrumbs,
  ColumnParent,
} from '@flamingo-stack/openframe-frontend-core/components/navigation';
import type { MouseEvent } from 'react';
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
import { crumbClick, type PushHref } from './crumb-click';

/** A page's first crumb: its module (or its page outside the navigation), and where that leads. */
export interface PageSection {
  label: string;
  href: string;
  /** The crumb before it on the section's own page: Mingo's, on its settings pages ("Mingo / Settings"). */
  group?: { label: string; href: string };
}

/**
 * The title of a page the navigation has no entry for (reached from Start Work, the chat
 * history's ⋯ or a notification). Path prefixes, compared as the sidebar's active checks are.
 */
const PAGES_OUTSIDE_NAV: ReadonlyArray<{ prefix: string; title: string }> = [
  { prefix: routes.mingo.memory(), title: 'Memory' },
  { prefix: routes.mingo.customization(), title: 'Customization' },
  { prefix: routes.mingo.settings(), title: 'Settings' },
  { prefix: routes.mingo.archive, title: 'Chat Archive' },
  { prefix: routes.approvals, title: 'Needs approval' },
  { prefix: routes.notifications(), title: 'Notifications' },
];

/**
 * Mingo's settings pages start their crumbs at Mingo ("Mingo / Customization"): "Settings" alone would read as the
 * workspace's Settings. Whichever way the page is named (its module or its title), by its path.
 */
const MINGO_GROUP = { label: 'Mingo', href: routes.mingo.home };
const PAGES_IN_A_GROUP: ReadonlyArray<{ prefix: string; group: PageSection['group'] }> = [
  { prefix: routes.mingo.customization(), group: MINGO_GROUP },
  { prefix: routes.mingo.settings(), group: MINGO_GROUP },
];

/** A crumb's plain click: the level's own (after `onLeave`), else its page as the user left it (`crumbClick`). */
function clickOf(level: ColumnParent | PageSection, push: PushHref, onLeave: (() => void) | undefined) {
  const own = 'onClick' in level ? level.onClick : undefined;
  if (!own) return crumbClick(level.href, push, onLeave);
  return (event: MouseEvent<HTMLAnchorElement>) => {
    onLeave?.();
    own(event);
  };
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
 * A module's other lists, beside its main page: an address of their own and no Back, as it has none. The navigation
 * has one entry per module, so it does not know them: Software's are its section switcher's (a new section is one here
 * too), the Devices module's one other list its Remote Sessions.
 */
const MODULE_LISTS: readonly string[] = [
  routes.devices.remoteSessions,
  ...Object.values(SOFTWARE_SECTIONS).map(section => section.href),
];

/**
 * A page under its section's lists, by its address alone: it will hand the header a Back, a title and its levels.
 * The page does that from an effect (`ColumnBackSlot`), after the server's HTML and the first paint of it: the header
 * draws the trail's start until then (`sectionTrailOf`), so nothing under it moves once the rest arrives.
 */
export function isBelowSection(pathname: string | null, section: PageSection | null): section is PageSection {
  if (!pathname || !section) return false;
  const path = withoutTrailingSlash(pathname);
  return path !== section.href.split('?')[0] && !MODULE_LISTS.includes(path);
}

/** The start of such a page's trail: its section, the link it stays in the whole one. */
export function sectionTrailOf(section: PageSection, push: PushHref): AppColumnHeaderCrumbs {
  return { parents: [{ ...section, onClick: clickOf(section, push, undefined) }] };
}

/** The levels above a page, its first crumb first, each with its click (`clickOf`). */
function levelsOf(section: PageSection | null, page: ColumnCrumbs, push: PushHref) {
  const first = page.section ?? section;
  const levels: ReadonlyArray<ColumnParent | PageSection> = first ? [first, ...page.parents] : page.parents;
  return levels.map(level => ({ ...level, onClick: clickOf(level, push, page.onLeave) }));
}

/**
 * The page header's breadcrumbs (CU-17tkuw6dnq7): a section's main page (no Back) its section's name alone, after its
 * group's on Mingo's settings pages ("Mingo / Settings"); a page with a Back, the section (or the one the page names
 * instead, CU-17tkuw6e71m), the levels the page passes
 * (`useColumnParents`), then its own title. Each crumb opens its page through `push` (the router's), as the user left
 * it when this page was opened over it (`crumbClick`); a level with its own click keeps it, after the page's `onLeave`.
 * A page with a Back and no title has no Back in its place either (CU-17tkuw6e71m): its levels alone, the last one
 * still a link; `null` only when it has none.
 */
export function pageCrumbsOf(
  section: PageSection | null,
  page: ColumnCrumbs | null,
  push: PushHref,
): AppColumnHeaderCrumbs | null {
  if (!page) {
    const group = section?.group;
    return {
      parents: group ? [{ ...group, onClick: clickOf(group, push, undefined) }] : [],
      current: section?.label ?? '',
    };
  }
  const parents = levelsOf(section, page, push);
  if (!page.title && !page.titleLoading) return parents.length > 0 ? { parents } : null;
  return { parents, current: page.title ?? '', currentLoading: page.titleLoading };
}

/**
 * The OSS shell's crumb row, above the page's own title, in place of its Back (CU-17tkuw6e71m): the section, the
 * levels, then the page itself, as Manhattan v2's header draws them on a phone (`pageCrumbsOf`); a page without a
 * title, its levels alone. `null` for a page without a Back (a section's main page), which has nothing above it.
 */
export function pageTrailOf(
  section: PageSection | null,
  page: ColumnCrumbs | null,
  push: PushHref,
): AppColumnHeaderCrumbs | null {
  return page ? pageCrumbsOf(section, page, push) : null;
}
