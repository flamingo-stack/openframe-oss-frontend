'use client';
'use no memo';

import { LoadingWhen, PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';
import {
  LOADING_PROFILE_FORM,
  type ProfileForm,
  type ProfileIncidentRule,
  profileFormSchema,
} from './profile-contract';
import { ProfileFormFields } from './profile-form';
import { showProfileSaveError } from './profile-save-error';
import { useProfileSubmit } from './use-profile-submit';
import { type Profile, useUpdateProfile } from './use-profiles';

const TITLE = 'Edit Profile';
const SUBTITLE = 'Changes reach the devices at their next check-in. Open incidents keep their severity and ticket.';

export type EditableProfile = { profile: Profile; rule: ProfileIncidentRule };

/**
 * The edit form, mounted once: while the profile is read (`record` null) the same fields are drawn in the loading
 * scope, and the record fills them when it lands (`values`), so nothing is swapped.
 */
export function EditProfileForm({ id, record }: { id: string; record: EditableProfile | null }) {
  const router = useRouter();
  const back = useSafeBack(routes.monitoring.profile(id));
  const { toast } = useToast();
  const update = useUpdateProfile();
  const loading = record === null;
  const form = useForm<ProfileForm>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: LOADING_PROFILE_FORM,
    values: record
      ? {
          name: record.profile.name,
          organizationIds: [...record.profile.organizationIds],
          payload: record.profile.payload,
          incidentRule: record.rule,
        }
      : undefined,
  });

  async function saveProfile({ organizationIds, incidentRule }: ProfileForm) {
    try {
      await update.mutateAsync({ id, organizationIds, incidentRule });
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
      title={TITLE}
      subtitle={SUBTITLE}
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
      loadingActions={loading}
      actions={[
        { label: 'Cancel', variant: 'outline', onClick: back },
        { label: 'Save Changes', variant: 'accent', onClick: () => save(), disabled: blocked },
      ]}
      backButton={{ label: record?.profile.name ?? 'Configuration Profile', onClick: back }}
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
