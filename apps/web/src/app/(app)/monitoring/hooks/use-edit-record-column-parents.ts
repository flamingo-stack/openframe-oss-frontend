'use client';

import { useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { recordLevels } from '@/app/components/shared/record-levels';

/**
 * The header's breadcrumbs of an edit page: <section> / <record> / Edit. The page's title is the record's name, so its
 * own crumb is named "Edit" instead of repeating it. A new record has no level, and its crumb is its title.
 */
export function useEditRecordColumnParents(
  href: string | null,
  record: { name: string } | null | undefined,
  loading: boolean,
): void {
  useColumnParents(recordLevels(href, record, loading), { current: href ? 'Edit' : undefined });
}
