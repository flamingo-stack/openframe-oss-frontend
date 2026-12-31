import type { PageBreadcrumbParent } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { SOFTWARE_SECTIONS, type SoftwareSectionId } from './shared/software-sections';

/** A list of Software as the level above its records: "Software" alone opens All Software, not that list. */
const listLevel = (id: SoftwareSectionId): readonly PageBreadcrumbParent[] => [
  { label: SOFTWARE_SECTIONS[id].label, href: SOFTWARE_SECTIONS[id].href },
];
export const SOFTWARE_VULNERABILITIES_PARENTS = listLevel('vulnerabilities');
export const SOFTWARE_ACTIONS_PARENTS = listLevel('actions');

/**
 * The level a page under a software title (Auto-update, Adopt) sits under in its column header's breadcrumbs
 * (CU-17tkuw6dnq7): the title's page, named as that page titles itself, linked to `href` (the page, or one of its
 * tabs). A bar while the title is read (`name` undefined).
 */
export function softwareTitleParent(href: string, name: string | undefined): PageBreadcrumbParent {
  if (name === undefined) return { label: '', href, loading: true };
  return { label: name, href };
}
