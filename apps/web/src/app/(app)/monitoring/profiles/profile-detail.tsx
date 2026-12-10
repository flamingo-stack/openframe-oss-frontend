'use client';

import { PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { MDM_PROFILE_CONTEXT_KIND } from '@/app/(app)/mingo/context/context-types';
import { useTrackOpenView } from '@/app/(app)/mingo/context/use-track-open-view';
import { SectionLoadError } from '@/app/components/shared';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';
import { ProfileDetailContent } from './profile-detail-content';
import { useProfile } from './use-profiles';

export function ProfileDetail({ id }: { id: string }) {
  const query = useProfile(id);
  const back = useSafeBack(routes.monitoring.profiles);
  useTrackOpenView(query.data ? { type: MDM_PROFILE_CONTEXT_KIND, id: query.data.id, label: query.data.name } : null, {
    loading: query.isPending,
  });

  if (query.data || query.isPending) return <ProfileDetailContent key={id} id={id} profile={query.data ?? null} />;

  return (
    <PageLayout title="Configuration Profile" backButton={{ label: 'Configuration Profiles', onClick: back }}>
      <SectionLoadError
        message={query.isError ? "Couldn't load the configuration profile." : 'Configuration profile unavailable.'}
        onRetry={() => void query.refetch()}
      />
    </PageLayout>
  );
}
