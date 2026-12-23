import type { ReactNode } from 'react';
import { ADMIN_ROLE_RESTRICTED_TITLE } from '@/lib/access';
import { TabEmptyState } from './tab-empty-state';

/**
 * Data tabs fed by Fleet when the person's role may not read it (`sources.fleet === 'skipped-no-access'`): only the
 * Owner and Admins pass the gateway's Fleet proxy until 17tkuw6b737 checks it against permissions, so the section
 * says who can see it instead of "still deploying" or "no data". The tab's own icon.
 */
export function TabAdminOnlyEmptyState({ icon }: { icon: ReactNode }) {
  return (
    <TabEmptyState
      icon={icon}
      title={ADMIN_ROLE_RESTRICTED_TITLE}
      description="These details come from Fleet, which only the Owner and Admins can read for now."
    />
  );
}
