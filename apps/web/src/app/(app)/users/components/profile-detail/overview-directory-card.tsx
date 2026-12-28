'use client';

import { FloatingTooltip } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, readInlineData } from 'react-relay';
import type {
  overviewDirectoryCard_account$data,
  overviewDirectoryCard_account$key,
} from '@/__generated__/overviewDirectoryCard_account.graphql';
import type { overviewDirectoryCardQuery as OverviewDirectoryCardQueryType } from '@/__generated__/overviewDirectoryCardQuery.graphql';
import { InfoCell } from '@/app/components/shared/info-cell';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { OrgUserSource } from '@/generated/schema-enums';
import { formatDate } from '@/lib/format-date';
import { parseInstant } from '@/lib/graphql-scalars';
import { adminRoleValue, liveDetailValue } from '../../utils/person-presentation';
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
 * What only the provider holds: a live read of a few calls, asked once for its three cells and apart from the person, so
 * that a slow or a failed one costs these cells and nothing else.
 */
const overviewDirectoryCardQuery = graphql`
  query overviewDirectoryCardQuery($id: ID!, $list: Boolean!) {
    directoryAccount(id: $id) @include(if: $list) {
      id
      details {
        otherAdminRoles
        department
        manager {
          displayName
          email
        }
      }
    }
  }
`;

type Account = overviewDirectoryCard_account$data;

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
 * One of the person's directory accounts (Figma IAM, 3.1, 3.17), titled by its directory, and by its address too where
 * the person has two in one directory. Department and Manager are on Microsoft 365's card only, by design.
 */
export function OverviewDirectoryCard({ account, shared }: { account: Account; shared: boolean }) {
  const created = account.directoryCreatedAt ? parseInstant(account.directoryCreatedAt) : null;
  const address = shared ? accountAddress(account) : null;
  const { data, isLoading } = useNonSuspendingQuery<OverviewDirectoryCardQueryType>(overviewDirectoryCardQuery, {
    id: account.id,
    list: true,
  });
  const details = data.directoryAccount?.details;
  const microsoft = account.source === OrgUserSource.MICROSOFT_365;
  return (
    <OverviewCard
      title={[linkedSystemName(account.source), address].filter(Boolean).join(', ')}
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
        {
          key: 'adminRole',
          node: (
            <InfoCell
              label="Admin Role"
              loading={isLoading}
              value={adminRoleValue(account.topAdmin, account.source, details)}
            />
          ),
        },
        microsoft && {
          key: 'department',
          node: (
            <InfoCell label="Department" loading={isLoading} value={liveDetailValue(details, details?.department)} />
          ),
        },
        microsoft && {
          key: 'manager',
          node: (
            <InfoCell
              label="Manager"
              loading={isLoading}
              value={liveDetailValue(details, details?.manager?.displayName || details?.manager?.email)}
            />
          ),
        },
        created && { key: 'created', node: <InfoCell label="Created" value={formatDate(created)} /> },
      ])}
    />
  );
}
