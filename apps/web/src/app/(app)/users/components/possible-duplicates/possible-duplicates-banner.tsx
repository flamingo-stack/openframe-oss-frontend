'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { possibleDuplicatesBannerQuery as BannerQueryType } from '@/__generated__/possibleDuplicatesBannerQuery.graphql';
import { useCustomerDetails } from '@/app/(app)/customers/hooks/use-customer-details';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { routes } from '@/lib/routes';
import { SoftwareNoticeBanner } from '../../../software/components/shared/software-notice-banner';
import { liveSystems } from '../link-accounts/join-texts';
import { duplicatesCountText, duplicatesDirectory } from './possible-duplicate-pair';

/** The count is the banner's; the pairs only tell which directory their synced profiles are from. */
const possibleDuplicatesBannerQuery = graphql`
  query possibleDuplicatesBannerQuery($organizationId: ID!, $first: Int!) {
    possibleDuplicates(organizationId: $organizationId, first: $first) {
      totalCount
      edges {
        node {
          syncedProfile {
            linkedAccounts {
              system
              state
            }
          }
        }
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`;

const PAIRS_READ = 20;

interface PossibleDuplicatesBannerProps {
  /** The customer whose Users tab this is: possible duplicates are listed per customer. */
  organizationId: string;
}

/**
 * Possible duplicates on a customer's Users tab (CONTRACT.md 0.12 §1, F130; Figma "IAM" 2.1): how many pairs of a
 * profile from the directory and one made by hand may be the same person, and Review, which opens them on a page of
 * their own. Nothing is drawn while the count is read, or when it is zero. A failed read shows its own error here, never
 * in place of the list below.
 */
export function PossibleDuplicatesBanner(props: PossibleDuplicatesBannerProps) {
  return (
    <ContentErrorBoundary label="possible-duplicates" message="Couldn't load the possible duplicates.">
      <BannerLoading {...props} />
    </ContentErrorBoundary>
  );
}

function BannerLoading(props: PossibleDuplicatesBannerProps) {
  return (
    <LoadingSuspense bare label="Loading possible duplicates">
      <BannerReader {...props} />
    </LoadingSuspense>
  );
}

/** While the count is read nothing is drawn: a line that may then go would push the list down and back. */
function BannerReader(props: PossibleDuplicatesBannerProps) {
  if (useLoadingScope()) return null;
  return <BannerQuery {...props} />;
}

function BannerQuery({ organizationId }: PossibleDuplicatesBannerProps) {
  const retryKey = useRetryKey();
  // A decision elsewhere on the list (This is a person, Not a person, Unlink) can make or end a pair.
  const changed = useListRefreshEpoch('directoryUsers');
  // The customer page's own read, cached under this tab.
  const { organization } = useCustomerDetails(organizationId);
  const { possibleDuplicates } = useLazyLoadQuery<BannerQueryType>(
    possibleDuplicatesBannerQuery,
    { organizationId, first: PAIRS_READ },
    { fetchPolicy: 'store-and-network', fetchKey: `${retryKey}:${changed}` },
  );
  const { totalCount, edges, pageInfo } = possibleDuplicates;
  if (totalCount === 0) return null;
  const directory = duplicatesDirectory(
    edges.map(({ node }) => liveSystems(node.syncedProfile)),
    !pageInfo.hasNextPage,
  );
  return (
    <SoftwareNoticeBanner
      title={duplicatesCountText(totalCount, organization?.name)}
      description={`A profile from ${directory} and one added by hand look like the same person. Join them or mark them as different people.`}
      actionLabel="Review"
      actionHref={routes.customers.duplicates(organizationId)}
    />
  );
}
