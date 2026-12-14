'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { profileCreateQuery as ProfileCreateQueryType } from '@/__generated__/profileCreateQuery.graphql';
import { useRetryKey } from '@/app/components/shared';
import { routes } from '@/lib/routes';
import { type ProfileForm, profileRuleSchema } from './profile-contract';
import { CreateProfileForm, NEW_PROFILE_TITLE } from './profile-create-form';
import { ProfilePageBoundary } from './profile-page-boundary';
import { toProfileRule } from './profile-record';

const profileCreateQuery = graphql`
  query profileCreateQuery {
    mdmProfileIncidentDefaults {
      ...profileRecord_rule
    }
  }
`;

type Draft = { draft?: Partial<ProfileForm> };

export function CreateProfile({ draft }: Draft) {
  return (
    <ProfilePageBoundary
      title={NEW_PROFILE_TITLE}
      back={{ label: 'Configuration Profiles', href: routes.monitoring.profiles }}
      message="Couldn't load incident defaults."
      resetKey="defaults"
    >
      <CreateProfileIsland draft={draft} />
    </ProfilePageBoundary>
  );
}

function CreateProfileIsland({ draft }: Draft) {
  return (
    <LoadingSuspense label="Loading incident defaults">
      <CreateProfileReader draft={draft} />
    </LoadingSuspense>
  );
}

function CreateProfileReader({ draft }: Draft) {
  if (useLoadingScope()) return <CreateProfileForm defaults={null} draft={draft} />;
  return <CreateProfileLive draft={draft} />;
}

function CreateProfileLive({ draft }: Draft) {
  const retryKey = useRetryKey();
  const { mdmProfileIncidentDefaults } = useLazyLoadQuery<ProfileCreateQueryType>(
    profileCreateQuery,
    {},
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  // A default this build does not know (a new severity) cannot seed the form.
  const rule = profileRuleSchema.safeParse(toProfileRule(mdmProfileIncidentDefaults));
  if (!rule.success) throw new Error('Unknown incident defaults');
  return <CreateProfileForm defaults={rule.data} draft={draft} />;
}
