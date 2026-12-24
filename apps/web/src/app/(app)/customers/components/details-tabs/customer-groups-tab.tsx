'use client';

import { UsersGroupIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { tenantPageErrorFallback } from '@/app/(app)/cloud-tenant-management/components/shared/tenant-page-error';
import { GroupsView } from '@/app/(app)/users/components/groups-list/groups-view';
import { ContentErrorBoundary, EMBEDDED_PAGE_OFFSET, EmptyState } from '@/app/components/shared';

const groupsTabError = tenantPageErrorFallback('Groups', "Couldn't load the groups.", EMBEDDED_PAGE_OFFSET);

interface CustomerGroupsTabProps {
  organizationId: string;
  /** The API refuses an archived customer's groups (NOT_FOUND), so the tab says so and asks for nothing. */
  archived?: boolean;
}

/**
 * Customer → Groups (Figma 733:99271): the directory groups that touch this customer. Its own boundary: a failed read
 * costs this tab, not the customer page and its other tabs.
 */
export function CustomerGroupsTab({ organizationId, archived = false }: CustomerGroupsTabProps) {
  if (archived) {
    return (
      <EmptyState
        icon={<UsersGroupIcon />}
        title="No groups"
        description="This customer is archived. Restore it to see its groups."
      />
    );
  }
  return (
    <ContentErrorBoundary label="CustomerGroups" resetKey={organizationId} fallback={groupsTabError}>
      <GroupsView organizationId={organizationId} />
    </ContentErrorBoundary>
  );
}
