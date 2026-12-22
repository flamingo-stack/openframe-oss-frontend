'use client';

import { TitleBlock } from '@flamingo-stack/openframe-frontend-core';
import type { ActionsMenuGroup, PageActionButton } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useTitleSkeletonLines } from '@/app/components/shared';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';

export const TENANT_DETAIL_TITLE = 'Tenant';

/**
 * The lines a typical tenant name takes while it loads: one. A phone's title line beside the "…" button holds about 25
 * characters (390 wide, measured 2026-12-22: "Google testopenframe" is 241 px), so a "<provider> <organisation>" name
 * fits it; one truncated line from `content-md` up.
 */
const TENANT_TITLE_SKELETON_LINES = { phone: 1, md: 1, lg: 1 } as const;

interface TenantDetailTitleProps {
  title: string;
  /** The title is the record's name and it is still loading — drawn as a bar. */
  loading?: boolean;
  /** Edit, and Reconnect while the tenant cannot be read. */
  actions?: PageActionButton[];
  /** The "…" menu beside them: a phone merges them all into it. */
  menuActions?: ActionsMenuGroup[];
  /** The record is not confirmed yet — the actions are drawn as placeholders in their own widths. */
  loadingActions?: boolean;
}

/** The details page's title and Back, for a page whose title is the record itself (canon `DetailTitle`). */
export function TenantDetailTitle({ title, loading, actions, menuActions, loadingActions }: TenantDetailTitleProps) {
  const titleSkeletonLines = useTitleSkeletonLines(TENANT_TITLE_SKELETON_LINES);
  const handleBack = useSafeBack(routes.cloudTenantManagement.list);
  return (
    <TitleBlock
      title={title}
      loading={loading}
      titleSkeletonLines={titleSkeletonLines}
      actions={actions}
      menuActions={menuActions}
      actionsVariant="menu-primary"
      loadingActions={loadingActions}
      backButton={{ label: 'Back', onClick: handleBack }}
    />
  );
}
