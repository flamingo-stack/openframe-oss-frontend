'use client';

import { PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { SectionLoadError } from '@/app/components/shared';
import { type ProfileForm, profileRuleSchema } from './profile-contract';
import { CreateProfileForm, NEW_PROFILE_TITLE } from './profile-create-form';
import { useProfileDefaults } from './use-profiles';

export function CreateProfile({ draft }: { draft?: Partial<ProfileForm> }) {
  const defaults = useProfileDefaults();

  // A new key when the defaults land (`useProfileForm`).
  if (defaults.isPending) return <CreateProfileForm key="loading" defaults={null} draft={draft} />;
  const rule = profileRuleSchema.safeParse(defaults.data);
  if (!rule.success) {
    return (
      <PageLayout title={NEW_PROFILE_TITLE}>
        <SectionLoadError message="Couldn't load incident defaults." onRetry={() => void defaults.refetch()} />
      </PageLayout>
    );
  }
  return <CreateProfileForm key="ready" defaults={rule.data} draft={draft} />;
}
