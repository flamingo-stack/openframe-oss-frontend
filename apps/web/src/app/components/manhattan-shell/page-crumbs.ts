import type {
  AppColumnHeaderCrumbs,
  ColumnCrumbs,
  ColumnParent,
} from '@flamingo-stack/openframe-frontend-core/components/navigation';
import type { MouseEvent } from 'react';
import { navModuleAt, navModulePath, navModuleSectionedLabel } from '@/lib/navigation-config';
import { routes } from '@/lib/routes';
import { crumbClick } from './crumb-click';

/** A page's first crumb: its module (or its page outside the navigation), and where that leads. */
export interface PageSection {
  label: string;
  href: string;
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

/** A crumb's plain click: the level's own (after `onLeave`), else back in history or its link (`crumbClick`). */
function clickOf(level: ColumnParent | PageSection, onLeave: (() => void) | undefined) {
  const own = 'onClick' in level ? level.onClick : undefined;
  if (!own) return crumbClick(level.href, onLeave);
  return (event: MouseEvent<HTMLAnchorElement>) => {
    onLeave?.();
    own(event);
  };
}

/**
 * The first crumb of a page: its module (or its page outside the navigation), and where that leads. The query picks
 * the module of a `?tab=` view, as the sidebar does: the Policies list is "Policies", as its pages are, not
 * "Monitoring" (CU-17tkuw6egng).
 */
export function sectionOf(pathname: string | null, search = ''): PageSection | null {
  if (!pathname) return null;
  const moduleId = navModuleAt(pathname, search);
  if (moduleId) return { label: navModuleSectionedLabel(moduleId), href: navModulePath(moduleId) };
  const page = PAGES_OUTSIDE_NAV.find(entry => pathname.startsWith(entry.prefix));
  return page ? { label: page.title, href: page.prefix } : null;
}

/**
 * The page header's breadcrumbs (CU-17tkuw6dnq7): a section's main page (no Back) its section's name alone; a page
 * with a Back, the section (or the one the page names instead, CU-17tkuw6e71m), the levels the page passes
 * (`useColumnParents`), then its own title. Each crumb goes back in history to its page when that page is the one
 * right behind (`crumbClick`), else opens it; a level with its own click keeps it, after the page's `onLeave`.
 * `null` for a page with a Back and no title: the header keeps the section's name and the Back.
 */
export function pageCrumbsOf(section: PageSection | null, page: ColumnCrumbs | null): AppColumnHeaderCrumbs | null {
  if (!page) return { parents: [], current: section?.label ?? '' };
  if (!page.title && !page.titleLoading) return null;
  const first = page.section ?? section;
  const levels: ReadonlyArray<ColumnParent | PageSection> = first ? [first, ...page.parents] : page.parents;
  return {
    parents: levels.map(level => ({ ...level, onClick: clickOf(level, page.onLeave) })),
    current: page.title ?? '',
    currentLoading: page.titleLoading,
  };
}
