'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { profileEditQuery as ProfileEditQueryType } from '@/__generated__/profileEditQuery.graphql';
import { useRetryKey } from '@/app/components/shared';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { routes } from '@/lib/routes';
import { profileRuleSchema } from './profile-contract';
import { EDIT_PROFILE_TITLE, EditProfileForm } from './profile-edit-form';
import { foundProfile, ProfilePageBoundary, ProfileUnavailableError } from './profile-page-boundary';
import { toProfile } from './profile-record';

const profileEditQuery = graphql`
  query profileEditQuery($id: ID!) {
    mdmProfile(id: $id) @catch(to: RESULT) {
      ...profileRecord_profile
    }
  }
`;

export function EditProfile({ id }: { id: string }) {
  return (
    <ProfilePageBoundary
      title={EDIT_PROFILE_TITLE}
      back={{ label: 'Configuration Profile', href: routes.monitoring.profile(id) }}
      message="Couldn't load the configuration profile."
      resetKey={id}
    >
      <EditProfileIsland id={id} />
    </ProfilePageBoundary>
  );
}

function EditProfileIsland({ id }: { id: string }) {
  return (
    <LoadingSuspense label="Loading configuration profile">
      <EditProfileReader id={id} />
    </LoadingSuspense>
  );
}

function EditProfileReader({ id }: { id: string }) {
  if (useLoadingScope()) return <EditProfileForm id={id} record={null} />;
  return <EditProfileLive id={id} />;
}

function EditProfileLive({ id }: { id: string }) {
  const retryKey = useRetryKey();
  const changed = useListRefreshEpoch('mdmProfiles');
  const { mdmProfile } = useLazyLoadQuery<ProfileEditQueryType>(
    profileEditQuery,
    { id },
    { fetchPolicy: 'store-and-network', fetchKey: `${retryKey}:${changed}` },
  );
  const profile = toProfile(foundProfile(mdmProfile));
  // A rule this build does not know (a new severity) cannot be shown in the form, so it is not edited here.
  const rule = profileRuleSchema.safeParse(profile.incidentRule);
  if (!rule.success) throw new ProfileUnavailableError();
  // Keyed: a new id on the same route is a new form, not the last profile's unsaved edits on the new one.
  return <EditProfileForm key={id} id={id} record={{ profile, rule: rule.data }} />;
}
