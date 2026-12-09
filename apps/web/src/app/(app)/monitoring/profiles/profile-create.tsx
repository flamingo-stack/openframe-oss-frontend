'use client';
'use no memo';

import { PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm, type UseFormReturn } from 'react-hook-form';
import { useGenerateWithAiAction } from '@/app/(app)/mingo/hooks/use-generate-with-ai-action';
import { useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';
import { DIALOG_INTENT } from '@/app/(app)/tickets/constants';
import { SectionLoadError } from '@/app/components/shared';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { routes } from '@/lib/routes';
import { type ProfileForm, type ProfileIncidentRule, profileFormSchema, profileRuleSchema } from './profile-contract';
import { ProfileFormFields, useInvalidProfileXml } from './profile-form';
import { useProfileSubmit } from './use-profile-submit';
import { useCreateProfile, useProfileDefaults } from './use-profiles';

const TITLE = 'New Profile';

export function CreateProfile({ draft }: { draft?: Partial<ProfileForm> }) {
  const defaults = useProfileDefaults();

  if (defaults.isPending)
    return (
      <PageLayout title={TITLE} loadingActions>
        {null}
      </PageLayout>
    );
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

/** The API's refusal of a name or a file goes under that field; anything else under the form and in a toast. */
export function showProfileSaveError(
  form: UseFormReturn<ProfileForm>,
  error: unknown,
  toast: ReturnType<typeof useToast>['toast'],
) {
  const message = getRelayErrorMessage(error, 'Failed to save the profile.');
  if (message.toLowerCase().includes('profile with this name')) {
    form.setError('name', { message }, { shouldFocus: true });
    return;
  }
  if (/syncml|bitlocker|locuri|xml/i.test(message)) {
    form.setError('payload', { message }, { shouldFocus: true });
    return;
  }
  form.setError('root', { message });
  toast({ title: 'Could not save the profile', description: message, variant: 'destructive' });
}

function CreateProfileForm({ defaults, draft }: { defaults: ProfileIncidentRule; draft?: Partial<ProfileForm> }) {
  const router = useRouter();
  const back = useSafeBack(routes.monitoring.profiles);
  const { toast } = useToast();
  const create = useCreateProfile();
  const generateWithAi = useGenerateWithAiAction(DIALOG_INTENT.CREATE_PROFILE);
  const form = useForm<ProfileForm>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: {
      name: draft?.name ?? '',
      organizationIds: draft?.organizationIds ?? [],
      payload: draft?.payload ?? '',
      incidentRule: draft?.incidentRule ?? defaults,
    },
  });
  const invalidXml = useInvalidProfileXml(form);

  async function createProfile(values: ProfileForm) {
    try {
      const { id } = await create.mutateAsync(values);
      toast({ title: 'Configuration profile saved', variant: 'success' });
      router.replace(routes.monitoring.profile(id));
    } catch (error) {
      showProfileSaveError(form, error, toast);
    }
  }

  const save = useProfileSubmit(form.handleSubmit, createProfile);
  const blocked = create.isPending || invalidXml;

  return (
    <PageLayout
      title={TITLE}
      subtitle="Upload or paste a Windows SyncML file, or describe the setting to Mingo."
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
      actions={[
        {
          label: 'Create with Mingo',
          variant: 'outline',
          icon: generateWithAi.icon,
          disabled: generateWithAi.disabled,
          onClick: () => useMingoLauncherStore.getState().startIntentChat(DIALOG_INTENT.CREATE_PROFILE),
        },
        { label: 'Cancel', variant: 'outline', onClick: back },
        { label: 'Save Profile', variant: 'accent', onClick: () => save(), disabled: blocked },
      ]}
      backButton={{ label: 'Configuration Profiles', onClick: back }}
    >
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
    </PageLayout>
  );
}
