'use client';

import { FloatingTooltip } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, readInlineData } from 'react-relay';
import type {
  overviewDirectoryCard_account$data,
  overviewDirectoryCard_account$key,
} from '@/__generated__/overviewDirectoryCard_account.graphql';
import { InfoCell } from '@/app/components/shared/info-cell';
import { formatDate } from '@/lib/format-date';
import { parseInstant } from '@/lib/graphql-scalars';
import { linkedSystemName } from '../../utils/profile-presentation';
import {
  accountAddress,
  lastSignInLabel,
  secondFactorValue,
  userStatusTag,
  userStatusTooltip,
} from '../../utils/user-presentation';
import { AdminRoleCell } from './admin-role-cell';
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
        {
          key: 'adminRole',
          node: <AdminRoleCell accountId={account.id} source={account.source} topAdmin={account.topAdmin} />,
        },
        created && { key: 'created', node: <InfoCell label="Created" value={formatDate(created)} /> },
      ])}
    />
  );
}
