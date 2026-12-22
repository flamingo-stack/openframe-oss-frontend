'use client';
// Main's apps/web/src/app/(app)/cloud-tenant-management/components/tenant-detail/tenant-detail-title.tsx, rendered while tenant-management-v2 is off. Deleted with the flag.

import { TitleBlock } from '@flamingo-stack/openframe-frontend-core';
import type { PageActionButton } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useTitleSkeletonLines } from '@/app/components/shared';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';

export const TENANT_DETAIL_TITLE_V1 = 'Tenant';

/**
 * The lines a typical tenant name takes while it loads: a customer's tenant name ("Test Andrii Microsoft") runs past
 * the ~20 characters a phone's title line holds, so two there; one truncated line from `content-md` up.
 */
const TENANT_TITLE_SKELETON_LINES = { phone: 2, md: 1, lg: 1 } as const;

interface TenantDetailTitleProps {
  title: string;
  /** The title is the record's name and it is still loading — drawn as a bar. */
  loading?: boolean;
  /** Reconnect and Edit; they hang on the route, not on the record. */
  actions?: PageActionButton[];
  /** The record is not confirmed yet — the actions are drawn as placeholders in their own widths. */
  loadingActions?: boolean;
}

/** The details page's title and Back, for a page whose title is the record itself (canon `DetailTitle`). */
export function TenantDetailTitleV1({ title, loading, actions, loadingActions }: TenantDetailTitleProps) {
  const titleSkeletonLines = useTitleSkeletonLines(TENANT_TITLE_SKELETON_LINES);
  const handleBack = useSafeBack(routes.cloudTenantManagement.list);
  return (
    <TitleBlock
      title={title}
      loading={loading}
      titleSkeletonLines={titleSkeletonLines}
      actions={actions}
      actionsVariant="icon-buttons"
      loadingActions={loadingActions}
      backButton={{ label: 'Back', onClick: handleBack }}
    />
  );
}
