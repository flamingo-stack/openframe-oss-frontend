'use client';

import { PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { MDM_PROFILE_CONTEXT_KIND } from '@/app/(app)/mingo/context/context-types';
import { useTrackOpenView } from '@/app/(app)/mingo/context/use-track-open-view';
import { SectionLoadError } from '@/app/components/shared';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';
import { profileRuleSchema } from './profile-contract';
import { EDIT_PROFILE_TITLE, EditProfileForm } from './profile-edit-form';
import { useProfile } from './use-profiles';

export function EditProfile({ id }: { id: string }) {
  const query = useProfile(id);
  const back = useSafeBack(routes.monitoring.profile(id));
  useTrackOpenView(query.data ? { type: MDM_PROFILE_CONTEXT_KIND, id: query.data.id, label: query.data.name } : null, {
    loading: query.isPending,
  });

  // A new key when the profile lands (`useProfileForm`).
  if (query.isPending) return <EditProfileForm key={`${id}:loading`} id={id} record={null} />;
  // A rule this build does not know (a new severity) cannot be shown in the form, so it is not edited here.
  const rule = query.data && profileRuleSchema.safeParse(query.data.incidentRule);
  if (query.data && rule?.success)
    return <EditProfileForm key={`${id}:ready`} id={id} record={{ profile: query.data, rule: rule.data }} />;
  return (
    <PageLayout title={EDIT_PROFILE_TITLE} backButton={{ label: 'Configuration Profile', onClick: back }}>
      <SectionLoadError
        message={query.isError ? "Couldn't load the configuration profile." : 'Configuration profile unavailable.'}
        onRetry={() => void query.refetch()}
      />
    </PageLayout>
  );
}
