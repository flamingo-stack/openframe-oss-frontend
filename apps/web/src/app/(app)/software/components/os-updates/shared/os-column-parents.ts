import type { PageBreadcrumbParent } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { routes } from '@/lib/routes';
import { SOFTWARE_SECTIONS } from '../../shared/software-sections';

/** The Settings page's title, and its level in the crumbs of the policy pages under it. */
export const OS_SETTINGS_TITLE = 'Settings';

/**
 * The levels between Software and a page under OS & Updates in its column header's breadcrumbs (CU-17tkuw6dnq7):
 * an update and Settings sit under OS & Updates, named as its tab names it; a policy under Settings too. Without
 * them the crumb before the page was "Software", which opens All Software, not the list the page was opened from.
 */
export const OS_UPDATES_PARENTS: readonly PageBreadcrumbParent[] = [
  { label: SOFTWARE_SECTIONS.os.label, href: SOFTWARE_SECTIONS.os.href },
];

export const OS_SETTINGS_PARENTS: readonly PageBreadcrumbParent[] = [
  ...OS_UPDATES_PARENTS,
  { label: OS_SETTINGS_TITLE, href: routes.software.osSettings },
];
