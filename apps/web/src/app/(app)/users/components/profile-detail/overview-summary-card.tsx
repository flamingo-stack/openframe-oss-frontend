'use client';

import { graphql, useFragment } from 'react-relay';
import type { overviewSummaryCard_profile$key } from '@/__generated__/overviewSummaryCard_profile.graphql';
import { InfoCell } from '@/app/components/shared/info-cell';
import { OverviewCard, type OverviewCell } from './overview-card';
import { OverviewSummaryCells } from './overview-summary-cells';

const overviewSummaryCardFragment = graphql`
  fragment overviewSummaryCard_profile on Profile {
    id
    notAPerson
    deprovisionedSince
    customers {
      organizationId
      name
    }
    linkedAccounts {
      system
      state
    }
    devices {
      machine {
        machineId
        nickname
        displayName
        hostname
      }
    }
  }
`;

/** The rows most people have, their labels known before the person is. */
const LOADING_CELLS: OverviewCell[] = [
  { key: 'customer', node: <InfoCell label="Customer" value={null} /> },
  { key: 'accounts', node: <InfoCell label="Linked Accounts" value={null} skeletonWidth="w-24" /> },
];

/** Summary (Figma IAM, 3.1, 3.6, 3.12, 4.3, 7.1): what the person is tied to, each value a way to it. */
export function OverviewSummaryCard({
  profile: profileKey,
}: {
  profile: overviewSummaryCard_profile$key | null | undefined;
}) {
  const profile = useFragment(overviewSummaryCardFragment, profileKey);
  return profile ? <OverviewSummaryCells profile={profile} /> : <OverviewCard title="Summary" cells={LOADING_CELLS} />;
}
