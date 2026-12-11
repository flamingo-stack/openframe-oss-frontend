'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { profileDetailQuery as ProfileDetailQueryType } from '@/__generated__/profileDetailQuery.graphql';
import { useRetryKey } from '@/app/components/shared';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { routes } from '@/lib/routes';
import { ProfileDetailContent } from './profile-detail-content';
import { ProfilePageBoundary, ProfileUnavailableError } from './profile-page-boundary';
import { toProfile } from './profile-record';

const profileDetailQuery = graphql`
  query profileDetailQuery($id: ID!) {
    mdmProfile(id: $id) {
      ...profileRecord_profile
    }
  }
`;

export function ProfileDetail({ id }: { id: string }) {
  return (
    <ProfilePageBoundary
      title="Configuration Profile"
      back={{ label: 'Configuration Profiles', href: routes.monitoring.profiles }}
      message="Couldn't load the configuration profile."
      resetKey={id}
    >
      <ProfileDetailIsland id={id} />
    </ProfilePageBoundary>
  );
}

function ProfileDetailIsland({ id }: { id: string }) {
  return (
    <LoadingSuspense label="Loading configuration profile">
      <ProfileDetailReader id={id} />
    </LoadingSuspense>
  );
}

function ProfileDetailReader({ id }: { id: string }) {
  if (useLoadingScope()) return <ProfileDetailContent id={id} profile={null} />;
  return <ProfileDetailLive id={id} />;
}

function ProfileDetailLive({ id }: { id: string }) {
  // The boundary's Retry re-issues the request; a change to any profile (a save, a retry, Mingo) reads it again.
  const retryKey = useRetryKey();
  const changed = useListRefreshEpoch('mdmProfiles');
  const { mdmProfile } = useLazyLoadQuery<ProfileDetailQueryType>(
    profileDetailQuery,
    { id },
    { fetchPolicy: 'store-and-network', fetchKey: `${retryKey}:${changed}` },
  );
  if (!mdmProfile) throw new ProfileUnavailableError();
  return <ProfileDetailContent id={id} profile={toProfile(mdmProfile)} />;
}
