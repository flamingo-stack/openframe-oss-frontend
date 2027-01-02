'use client';

import { SOFTWARE_ACTION_DETAIL_TITLE } from '@flamingo-stack/openframe-frontend-core/components/features';
import { useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { useRequiredIdParam } from '@/app/hooks/use-required-id-param';
import { routes } from '@/lib/routes';
import { SoftwareActionDetailView } from '../../components/action-detail/software-action-detail-view';
import { SoftwarePageShell } from '../../components/shared/software-page-shell';
import { useSoftwareManagementGate } from '../../components/shared/use-software-management-gate';
import { SOFTWARE_ACTIONS_PARENTS } from '../../components/software-column-parents';

export default function SoftwareActionDetailsPage() {
  const gate = useSoftwareManagementGate();
  useColumnParents(SOFTWARE_ACTIONS_PARENTS);
  // A missing id is a truncated link, not a page: bounce to the list.
  const actionId = useRequiredIdParam(routes.software.actions);

  if (!actionId) return null;

  return (
    <SoftwarePageShell title={SOFTWARE_ACTION_DETAIL_TITLE} errorMessage="Couldn't load this run." subPage>
      {/* The tables are sections of a longer page: in the grid layout the page scrolls, not a table. */}
      <TableLayoutScope>
        <SoftwareActionDetailView actionId={actionId} loading={gate === 'loading'} />
      </TableLayoutScope>
    </SoftwarePageShell>
  );
}
