'use client';
'use no memo';

import { LoadingWhen, PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import type { UseFormReturn } from 'react-hook-form';
import { useGenerateWithAiAction } from '@/app/(app)/mingo/hooks/use-generate-with-ai-action';
import { useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';
import { DIALOG_INTENT } from '@/app/(app)/tickets/constants';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';
import type { ProfileForm, ProfileIncidentRule } from './profile-contract';
import { ProfileFormFields, useInvalidProfileXml } from './profile-form';
import { showProfileSaveError } from './profile-save-error';
import { useProfileForm } from './use-profile-form';
import { useCreateProfile } from './use-profile-mutations';
import { useProfileSubmit } from './use-profile-submit';

export const NEW_PROFILE_TITLE = 'New Profile';

/**
 * The new-profile form: the incident defaults with Mingo's draft over them. While the defaults are read (`defaults`
 * null) the same page is drawn in the loading scope, and the loaded form is a new element (`useProfileForm`).
 */
export function CreateProfileForm({
  defaults,
  draft,
}: {
  defaults: ProfileIncidentRule | null;
  draft?: Partial<ProfileForm>;
}) {
  const router = useRouter();
  const back = useSafeBack(routes.monitoring.profiles);
  const { toast } = useToast();
  const create = useCreateProfile();
  const generateWithAi = useGenerateWithAiAction(DIALOG_INTENT.CREATE_PROFILE);
  const loaded: ProfileForm | undefined = defaults
    ? {
        name: draft?.name ?? '',
        organizationIds: draft?.organizationIds ?? [],
        payload: draft?.payload ?? '',
        incidentRule: draft?.incidentRule ?? defaults,
      }
    : undefined;
  const form: UseFormReturn<ProfileForm> = useProfileForm(loaded);
  const loading = defaults === null;
  const invalidXml = useInvalidProfileXml(form);

  async function createProfile(values: ProfileForm) {
    try {
      const { id } = await create.commit(values);
      toast({ title: 'Configuration profile saved', variant: 'success' });
      router.replace(routes.monitoring.profile(id));
    } catch (error) {
      showProfileSaveError(form, error, toast);
    }
  }

  const save = useProfileSubmit(form.handleSubmit, createProfile);
  const blocked = loading || create.isPending || invalidXml;

  return (
    <PageLayout
      title={NEW_PROFILE_TITLE}
      subtitle={
        generateWithAi
          ? 'Upload or paste a Windows SyncML file, or describe the setting to Mingo.'
          : 'Upload or paste a Windows SyncML file.'
      }
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
      loadingActions={loading}
      actions={[
        ...(generateWithAi
          ? [
              {
                label: 'Create with Mingo',
                variant: 'outline' as const,
                icon: generateWithAi.icon,
                disabled: generateWithAi.disabled,
                onClick: () => useMingoLauncherStore.getState().startIntentChat(DIALOG_INTENT.CREATE_PROFILE),
              },
            ]
          : []),
        { label: 'Cancel', variant: 'outline', onClick: back },
        { label: 'Save Profile', variant: 'accent', onClick: () => save(), disabled: blocked },
      ]}
      backButton={{ label: 'Configuration Profiles', onClick: back }}
    >
      <LoadingWhen loading={loading}>
        <form
          onSubmit={blocked ? event => event.preventDefault() : save}
          className="flex flex-col gap-[var(--spacing-system-l)]"
        >
          <button type="submit" hidden disabled={blocked} aria-label="Save Profile" />
          <ProfileFormFields
            form={form}
            invalidXml={invalidXml}
            customersHelp="The profile goes to every device in MDM of the customers you pick, and to devices that enroll later."
          />
        </form>
      </LoadingWhen>
    </PageLayout>
  );
}
