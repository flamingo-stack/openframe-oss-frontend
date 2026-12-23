'use client';

import { LoadingWhen, PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { MDM_PROFILE_CONTEXT_KIND } from '@/app/(app)/mingo/context/context-types';
import { useTrackOpenView } from '@/app/(app)/mingo/context/use-track-open-view';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { pluralize } from '@/lib/pluralize';
import { routes } from '@/lib/routes';
import { ProfileDeviceResults } from './profile-device-results';
import { ProfileMetadata } from './profile-metadata';
import { profileDeviceTotal } from './profile-metrics';
import type { Profile } from './profile-record';
import { useDeleteProfile } from './use-profile-mutations';

function deleteDescription(devices: number): string {
  const removal = devices
    ? `OpenFrame asks ${pluralize(devices, 'device')} to delete the setting at their next check-in.`
    : 'No devices are currently listed for this profile. Previously assigned devices may still be waiting to remove the setting.';
  return `${removal} Windows removes it where it can; some settings keep their last value but are no longer enforced.`;
}

/** The profile's page; while the profile is read (`profile` null) the same page is drawn in the loading scope. */
export function ProfileDetailContent({ id, profile }: { id: string; profile: Profile | null }) {
  const router = useRouter();
  const back = useSafeBack(routes.monitoring.profiles);
  const { toast } = useToast();
  const remove = useDeleteProfile();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const requires = usePermissionRequirement('DEVICES_MANAGE');
  const loading = profile === null;
  useTrackOpenView(profile ? { type: MDM_PROFILE_CONTEXT_KIND, id: profile.id, label: profile.name } : null, {
    loading,
  });

  async function deleteProfile() {
    try {
      await remove.commit(id);
      setConfirmDelete(false);
      toast({ title: 'Configuration profile deleted', variant: 'success' });
      router.replace(routes.monitoring.profiles);
    } catch (error) {
      toast({
        title: 'Could not delete the profile',
        description: getRelayErrorMessage(error),
        variant: 'destructive',
      });
    }
  }

  return (
    <LoadingWhen loading={loading}>
      <PageLayout
        title={profile?.name ?? ''}
        loading={loading}
        loadingActions={loading}
        backButton={{ label: 'Configuration Profiles', onClick: back }}
        actions={[
          { label: 'Edit Profile', variant: 'outline', requires, href: routes.monitoring.profileEdit(id) },
          { label: 'Delete Profile', variant: 'outline', requires, onClick: () => setConfirmDelete(true) },
        ]}
        className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
      >
        <ProfileMetadata profile={profile} />
        {profile && (
          <ProfileDeviceResults
            profileId={id}
            customerIds={profile.organizationIds}
            deviceTotal={profileDeviceTotal(profile)}
          />
        )}
        {profile && confirmDelete && (
          <ConfirmDialog
            open
            onOpenChange={setConfirmDelete}
            title={`Delete “${profile.name}”?`}
            description={deleteDescription(profileDeviceTotal(profile))}
            confirmLabel="Delete Profile"
            isPending={remove.isPending}
            onConfirm={deleteProfile}
          />
        )}
      </PageLayout>
    </LoadingWhen>
  );
}
