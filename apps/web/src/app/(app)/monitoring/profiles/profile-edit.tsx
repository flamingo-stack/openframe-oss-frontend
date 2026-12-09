'use client';
'use no memo';

import { PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { MDM_PROFILE_CONTEXT_KIND } from '@/app/(app)/mingo/context/context-types';
import { useTrackOpenView } from '@/app/(app)/mingo/context/use-track-open-view';
import { SectionLoadError } from '@/app/components/shared';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';
import { type ProfileForm, type ProfileIncidentRule, profileFormSchema, profileRuleSchema } from './profile-contract';
import { showProfileSaveError } from './profile-create';
import { ProfileFormFields } from './profile-form';
import { useProfileSubmit } from './use-profile-submit';
import { type Profile, useProfile, useUpdateProfile } from './use-profiles';

const TITLE = 'Edit Profile';
const SUBTITLE = 'Changes reach the devices at their next check-in. Open incidents keep their severity and ticket.';

export function EditProfile({ id }: { id: string }) {
  const query = useProfile(id);
  const back = useSafeBack(routes.monitoring.profile(id));
  useTrackOpenView(query.data ? { type: MDM_PROFILE_CONTEXT_KIND, id: query.data.id, label: query.data.name } : null, {
    loading: query.isPending,
  });

  // A rule this build does not know (a new severity) cannot be shown in the form, so it is not edited here.
  const rule = query.data && profileRuleSchema.safeParse(query.data.incidentRule);
  if (query.data && rule?.success) return <EditProfileForm key={id} profile={query.data} rule={rule.data} />;
  if (query.isPending)
    return (
      <PageLayout title={TITLE} loadingActions>
        {null}
      </PageLayout>
    );
  return (
    <PageLayout title={TITLE} backButton={{ label: 'Configuration Profile', onClick: back }}>
      <SectionLoadError
        message={query.isError ? "Couldn't load the configuration profile." : 'Configuration profile unavailable.'}
        onRetry={() => void query.refetch()}
      />
    </PageLayout>
  );
}

function EditProfileForm({ profile, rule }: { profile: Profile; rule: ProfileIncidentRule }) {
  const router = useRouter();
  const back = useSafeBack(routes.monitoring.profile(profile.id));
  const { toast } = useToast();
  const update = useUpdateProfile();
  const form = useForm<ProfileForm>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: {
      name: profile.name,
      organizationIds: [...profile.organizationIds],
      payload: profile.payload,
      incidentRule: rule,
    },
  });

  async function saveProfile({ organizationIds, incidentRule }: ProfileForm) {
    try {
      await update.mutateAsync({ id: profile.id, organizationIds, incidentRule });
      toast({ title: 'Configuration profile saved', variant: 'success' });
      router.replace(routes.monitoring.profile(profile.id));
    } catch (error) {
      showProfileSaveError(form, error, toast);
    }
  }

  const save = useProfileSubmit(form.handleSubmit, saveProfile);

  return (
    <PageLayout
      title={TITLE}
      subtitle={SUBTITLE}
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
      actions={[
        { label: 'Cancel', variant: 'outline', onClick: back },
        { label: 'Save Changes', variant: 'accent', onClick: () => save(), disabled: update.isPending },
      ]}
      backButton={{ label: profile.name, onClick: back }}
    >
      <form onSubmit={save} className="flex flex-col gap-[var(--spacing-system-l)]">
        <button type="submit" hidden disabled={update.isPending} aria-label="Save Changes" />
        <ProfileFormFields
          form={form}
          locked
          invalidXml={false}
          customersHelp="The profile goes to every device in MDM of these customers, and to devices that enroll later."
        />
      </form>
    </PageLayout>
  );
}
