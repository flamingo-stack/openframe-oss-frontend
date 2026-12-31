'use client';

import {
  type PageBreadcrumbParent,
  useColumnParents,
} from '@flamingo-stack/openframe-frontend-core/components/navigation';

/** No levels: what a failed read registers (a `ContentErrorBoundary` fallback), so the header keeps only its title. */
export const NO_LEVELS: readonly PageBreadcrumbParent[] = [];

/**
 * Levels for the page header's breadcrumbs, registered from where they are read (CU-17tkuw6e71m): a component deep in
 * a page hands the header the levels it knows (`useColumnParents`) and draws nothing itself.
 */
export function HeaderLevels({ parents }: { parents: readonly PageBreadcrumbParent[] }) {
  useColumnParents(parents);
  return null;
}
