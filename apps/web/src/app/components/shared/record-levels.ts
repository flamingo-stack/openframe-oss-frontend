import type { PageBreadcrumbParent } from '@flamingo-stack/openframe-frontend-core/components/navigation';

/**
 * The level an edit page sits under in the header's breadcrumbs: the record's own page, named as that page titles
 * itself. A bar while it is read; none for a new record (`href` null, no page yet) or one that could not be read.
 */
export function recordLevels(
  href: string | null,
  record: { name: string } | null | undefined,
  loading: boolean,
): PageBreadcrumbParent[] {
  if (!href) return [];
  if (loading) return [{ label: '', href, loading: true }];
  if (!record?.name) return [];
  return [{ label: record.name, href }];
}
