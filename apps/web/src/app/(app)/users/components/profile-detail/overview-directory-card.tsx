'use client';

import { FloatingTooltip } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, readInlineData } from 'react-relay';
import type {
  overviewDirectoryCard_account$data,
  overviewDirectoryCard_account$key,
} from '@/__generated__/overviewDirectoryCard_account.graphql';
import type { overviewDirectoryCardRolesQuery as RolesQueryType } from '@/__generated__/overviewDirectoryCardRolesQuery.graphql';
import { InfoCell } from '@/app/components/shared/info-cell';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { formatDate } from '@/lib/format-date';
import { parseInstant } from '@/lib/graphql-scalars';
import { adminRoleValue } from '../../utils/person-presentation';
import { linkedSystemName } from '../../utils/profile-presentation';
import {
  accountAddress,
  lastSignInLabel,
  secondFactorValue,
  userStatusTag,
  userStatusTooltip,
} from '../../utils/user-presentation';
import { OverviewCard, presentCells } from './overview-card';

/** What OpenFrame stores of the account: it is read with the person. */
const overviewDirectoryCardFragment = graphql`
  fragment overviewDirectoryCard_account on DirectoryAccount @inline {
    id
    source
    email
    signInName
    status
    statusReason
    statusDetail
    lastSignInAt
    signInData
    secondFactor
    topAdmin
    directoryCreatedAt
  }
`;

/**
 * The admin roles below the top one are a live read at the provider (a few calls): asked apart, so that a slow or a
 * failed one costs this cell and nothing else.
 */
const overviewDirectoryCardRolesQuery = graphql`
  query overviewDirectoryCardRolesQuery($id: ID!, $list: Boolean!) {
    directoryAccount(id: $id) @include(if: $list) {
      id
      details {
        otherAdminRoles
      }
    }
  }
`;

type Account = overviewDirectoryCard_account$data;

function AdminRoleCell({ account }: { account: Account }) {
  const { data, isLoading } = useNonSuspendingQuery<RolesQueryType>(overviewDirectoryCardRolesQuery, {
    id: account.id,
    list: true,
  });
  return (
    <InfoCell
      label="Admin Role"
      loading={isLoading}
      value={adminRoleValue(account.topAdmin, account.source, data.directoryAccount?.details)}
    />
  );
}

function StatusValue({ account }: { account: Account }) {
  const tooltip = userStatusTooltip(account.statusReason, account.statusDetail);
  return (
    <FloatingTooltip content={tooltip} disabled={!tooltip} as="span">
      <span>{userStatusTag(account.status).label}</span>
    </FloatingTooltip>
  );
}

export function readDirectoryCardAccount(ref: overviewDirectoryCard_account$key): Account {
  return readInlineData(overviewDirectoryCardFragment, ref);
}

/**
 * One of the person's directory accounts (Figma IAM, 3.1), titled by its directory, and by its address too where the
 * person has two in one directory.
 */
export function OverviewDirectoryCard({ account, shared }: { account: Account; shared: boolean }) {
  const created = account.directoryCreatedAt ? parseInstant(account.directoryCreatedAt) : null;
  const address = shared ? accountAddress(account) : null;
  return (
    <OverviewCard
      title={[linkedSystemName(account.source), address].filter(Boolean).join(' · ')}
      cells={presentCells([
        { key: 'status', node: <InfoCell label="Status" value={<StatusValue account={account} />} /> },
        {
          key: 'lastSignIn',
          node: (
            <InfoCell
              label="Last Sign-in"
              value={lastSignInLabel(account.lastSignInAt, account.signInData, 'calendar')}
            />
          ),
        },
        { key: 'secondFactor', node: <InfoCell label="2FA" value={secondFactorValue(account.secondFactor)} /> },
        { key: 'adminRole', node: <AdminRoleCell account={account} /> },
        created && { key: 'created', node: <InfoCell label="Created" value={formatDate(created)} /> },
      ])}
    />
  );
}
