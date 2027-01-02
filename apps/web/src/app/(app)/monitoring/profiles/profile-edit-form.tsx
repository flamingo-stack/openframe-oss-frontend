'use client';
'use no memo';

import { useLeavePage } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { LoadingWhen, PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import type { UseFormReturn } from 'react-hook-form';
import { MDM_PROFILE_CONTEXT_KIND } from '@/app/(app)/mingo/context/context-types';
import { useTrackOpenView } from '@/app/(app)/mingo/context/use-track-open-view';
import { recordLevels } from '@/app/components/shared/record-levels';
import { routes } from '@/lib/routes';
import type { ProfileForm, ProfileIncidentRule } from './profile-contract';
import { ProfileFormFields } from './profile-form';
import type { Profile } from './profile-record';
import { showProfileSaveError } from './profile-save-error';
import { useProfileForm } from './use-profile-form';
import { useUpdateProfile } from './use-profile-mutations';
import { useProfileSubmit } from './use-profile-submit';

export const EDIT_PROFILE_TITLE = 'Edit Profile';
const SUBTITLE = 'Changes reach the devices at their next check-in. Open incidents keep their severity and ticket.';

export type EditableProfile = { profile: Profile; rule: ProfileIncidentRule };

/**
 * The edit form; while the profile is read (`record` null) the same page is drawn in the loading scope, and the loaded
 * form is a new element (`useProfileForm`).
 */
export function EditProfileForm({ id, record }: { id: string; record: EditableProfile | null }) {
  const router = useRouter();
  const back = useLeavePage(routes.monitoring.profile(id));
  const { toast } = useToast();
  const update = useUpdateProfile();
  const loading = record === null;
  useTrackOpenView(
    record ? { type: MDM_PROFILE_CONTEXT_KIND, id: record.profile.id, label: record.profile.name } : null,
    { loading },
  );
  const loaded: ProfileForm | undefined = record
    ? {
        name: record.profile.name,
        organizationIds: [...record.profile.organizationIds],
        payload: record.profile.payload,
        incidentRule: record.rule,
      }
    : undefined;
  const form: UseFormReturn<ProfileForm> = useProfileForm(loaded);

  async function saveProfile({ organizationIds, incidentRule }: ProfileForm) {
    try {
      await update.commit({ id, organizationIds, incidentRule });
      toast({ title: 'Configuration profile saved', variant: 'success' });
      router.replace(routes.monitoring.profile(id));
    } catch (error) {
      showProfileSaveError(form, error, toast);
    }
  }

  const save = useProfileSubmit(form.handleSubmit, saveProfile);
  const blocked = loading || update.isPending;

  return (
    <PageLayout
      title={EDIT_PROFILE_TITLE}
      subtitle={SUBTITLE}
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
      loadingActions={loading}
      actions={[
        { label: 'Cancel', variant: 'outline', onClick: back },
        { label: 'Save Changes', variant: 'accent', onClick: () => save(), disabled: blocked },
      ]}
      breadcrumbs={recordLevels(routes.monitoring.profile(id), record?.profile, loading)}
    >
      <LoadingWhen loading={loading}>
        <form
          onSubmit={blocked ? event => event.preventDefault() : save}
          className="flex flex-col gap-[var(--spacing-system-l)]"
        >
          <button type="submit" hidden disabled={blocked} aria-label="Save Changes" />
          <ProfileFormFields
            form={form}
            locked
            invalidXml={false}
            customersHelp="The profile goes to every device in MDM of these customers, and to devices that enroll later."
          />
        </form>
      </LoadingWhen>
    </PageLayout>
  );
}
