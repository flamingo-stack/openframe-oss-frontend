'use client';
'use no memo';

import { PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { SectionLoadError } from '@/app/components/shared';
import { type ProfileForm, profileRuleSchema } from './profile-contract';
import { CreateProfileForm } from './profile-create-form';
import { useProfileDefaults } from './use-profiles';

const TITLE = 'New Profile';

export function CreateProfile({ draft }: { draft?: Partial<ProfileForm> }) {
  const defaults = useProfileDefaults();

  if (defaults.isPending) return <CreateProfileForm defaults={null} draft={draft} />;
  const rule = profileRuleSchema.safeParse(defaults.data);
  if (!rule.success) {
    return (
      <PageLayout title={TITLE}>
        <SectionLoadError message="Couldn't load incident defaults." onRetry={() => void defaults.refetch()} />
      </PageLayout>
    );
  }
  return <CreateProfileForm defaults={rule.data} draft={draft} />;
}
