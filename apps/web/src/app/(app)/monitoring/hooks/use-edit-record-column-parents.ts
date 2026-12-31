'use client';

import {
  type PageBreadcrumbParent,
  useColumnParents,
} from '@flamingo-stack/openframe-frontend-core/components/navigation';

/**
 * The level an edit page (Edit Policy, Edit Query) sits under in its column header's breadcrumbs (CU-17tkuw6dnq7): the
 * record's own page, named as that page titles itself. A bar while it is read; none for a new record (`href` null, no
 * page yet) or one that could not be read.
 */
export function editRecordColumnParents(
  href: string | null,
  record: { name: string } | null | undefined,
  loading: boolean,
): PageBreadcrumbParent[] {
  if (!href) return [];
  if (loading) return [{ label: '', href, loading: true }];
  if (!record) return [];
  return [{ label: record.name, href }];
}

/**
 * The header's breadcrumbs of an edit page: <section> / <record> / Edit. The page's title is the record's name, so its
 * own crumb is named "Edit" instead of repeating it. A new record has no level, and its crumb is its title.
 */
export function useEditRecordColumnParents(
  href: string | null,
  record: { name: string } | null | undefined,
  loading: boolean,
): void {
  useColumnParents(editRecordColumnParents(href, record, loading), { current: href ? 'Edit' : undefined });
}
