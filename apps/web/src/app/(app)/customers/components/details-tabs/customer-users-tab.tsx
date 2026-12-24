'use client';

import { UsersIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { tenantPageErrorFallback } from '@/app/(app)/cloud-tenant-management/components/shared/tenant-page-error';
import { UsersView } from '@/app/(app)/users/components/users-list/users-view';
import { ContentErrorBoundary, EMBEDDED_PAGE_OFFSET, EmptyState } from '@/app/components/shared';

const usersTabError = tenantPageErrorFallback('Users', "Couldn't load the users.", EMBEDDED_PAGE_OFFSET);

interface CustomerUsersTabProps {
  organizationId: string;
  /** The API refuses an archived customer's users (NOT_FOUND), so the tab says so and asks for nothing. */
  archived?: boolean;
}

/**
 * Customer → Users (Figma 733:98943): the directory users this customer's rules claim. Its own boundary: a failed
 * read costs this tab, not the customer page and its other tabs.
 */
export function CustomerUsersTab({ organizationId, archived = false }: CustomerUsersTabProps) {
  if (archived) {
    return (
      <EmptyState
        icon={<UsersIcon />}
        title="No users"
        description="This customer is archived. Restore it to see its users."
      />
    );
  }
  return (
    <ContentErrorBoundary label="CustomerUsers" resetKey={organizationId} fallback={usersTabError}>
      <UsersView organizationId={organizationId} embedded />
    </ContentErrorBoundary>
  );
}
