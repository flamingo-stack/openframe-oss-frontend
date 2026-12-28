'use client';

import { Link01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionRequirement,
  Button,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import type { linkedAccountsSection_profile$data } from '@/__generated__/linkedAccountsSection_profile.graphql';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { routes } from '@/lib/routes';
import { CustomerTabHeader } from '../../../customers/components/details-tabs/customer-tab-header';
import { linkedAccountColumns } from './linked-accounts-columns';
import { LINK_ACCOUNTS_LABEL, LINKED_ACCOUNTS_TITLE, type LinkedAccountRow } from './linked-accounts-rows';
import { useUnlinkAccount } from './use-unlink-account';

/** A person has one account, or one per provider. */
const SKELETON_ROWS = 1;
const getRowId = (row: LinkedAccountRow) => row.id;

function LinkAccountsButton({
  onLink,
  disabled,
  requires,
}: {
  onLink: () => void;
  disabled: boolean;
  requires: ActionRequirement;
}) {
  return (
    <RequirementTooltip requires={requires}>
      <Button
        variant="outline"
        leftIcon={<Link01Icon className="text-ods-text-secondary" />}
        disabled={disabled || isUnmet(requires)}
        onClick={onLink}
      >
        {LINK_ACCOUNTS_LABEL}
      </Button>
    </RequirementTooltip>
  );
}

/** The heading and the table, from the rows it is handed (null while the person or their directories are read). */
export function LinkedAccountsTable({
  profile,
  rows,
}: {
  profile: Pick<linkedAccountsSection_profile$data, 'id' | 'displayName' | 'notAPerson'> | null;
  rows: readonly LinkedAccountRow[] | null;
}) {
  const loading = useLoadingScope();
  const tableGrid = useTableGrid('profile-linked-accounts');
  const router = useRouter();
  // Link and Unlink write the person (Manage on Cloud tenants, RBAC).
  const manage = usePermissionRequirement('CLOUD_TENANTS_MANAGE');
  const onLink = () => {
    if (profile) router.push(routes.users.link(profile.id));
  };
  const { requestUnlink, unlinking, confirmation } = useUnlinkAccount({
    id: profile?.id ?? '',
    name: profile?.displayName ?? '',
  });
  const placeholderRows = useMemo(
    () => (loading ? loadingPlaceholderRows<LinkedAccountRow>(SKELETON_ROWS) : null),
    [loading],
  );
  const table = useDataTable<LinkedAccountRow>({
    data: placeholderRows ?? ((rows ?? []) as LinkedAccountRow[]),
    columns: linkedAccountColumns({ onUnlink: requestUnlink, unlinking, onLink, requires: manage }),
    getRowId,
    enableSorting: false,
  });
  return (
    <>
      <CustomerTabHeader
        title={LINKED_ACCOUNTS_TITLE}
        // A person marked not a person is never joined.
        rightActions={
          !profile?.notAPerson && <LinkAccountsButton onLink={onLink} disabled={loading} requires={manage} />
        }
      />
      <LiveTable {...tableGrid} table={table} skeletonRows={SKELETON_ROWS} loadingCells={loading} itemName="result" />
      {confirmation}
    </>
  );
}
