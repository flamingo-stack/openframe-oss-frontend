import type { PageBreadcrumbParent } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { SCRIPT_DETAILS_TITLE } from './script-details-title';

/**
 * The level a page under a script (Run Script, a run's details) sits under in its column header's breadcrumbs
 * (CU-17tkuw6dnq7): the script, named as its own page titles it, linked to `href` (its details, or one of their
 * tabs). A bar while the script is read (`script` undefined).
 */
export function scriptColumnParent(href: string, script: { name?: string | null } | undefined): PageBreadcrumbParent {
  if (!script) return { label: '', href, loading: true };
  return { label: script.name || SCRIPT_DETAILS_TITLE, href };
}
