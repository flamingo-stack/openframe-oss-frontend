'use client';
'use no memo';

import { Button, Input, PageLayout, Textarea } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useGenerateWithAiAction } from '@/app/(app)/mingo/hooks/use-generate-with-ai-action';
import { useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';
import { DIALOG_INTENT } from '@/app/(app)/tickets/constants';
import { SectionLoadError } from '@/app/components/shared';
import { routes } from '@/lib/routes';
import { type ProfileForm, type ProfileIncidentRule, profileFormSchema, profileRuleSchema } from './profile-contract';
import { ProfileCustomersField, ProfileIncidentFields } from './profile-fields';
import { registerProfileFileReader } from './profile-file-check';
import { useProfileSubmit } from './use-profile-submit';
import { useCreateProfile, useProfileDefaults } from './use-profiles';

const profileList = routes.monitoring.root({ tab: 'profiles' });

export function CreateProfile({ draft }: { draft?: Partial<ProfileForm> }) {
  const defaults = useProfileDefaults();

  if (defaults.isPending)
    return (
      <PageLayout title="New Configuration Profile" loadingActions>
        {null}
      </PageLayout>
    );
  const rule = profileRuleSchema.safeParse(defaults.data);
  if (!rule.success) {
    return (
      <PageLayout title="New Configuration Profile">
        <SectionLoadError message="Couldn't load incident defaults." onRetry={() => void defaults.refetch()} />
      </PageLayout>
    );
  }
  return <CreateProfileForm defaults={rule.data} draft={draft} />;
}

function CreateProfileForm({ defaults, draft }: { defaults: ProfileIncidentRule; draft?: Partial<ProfileForm> }) {
  const router = useRouter();
  const { toast } = useToast();
  const create = useCreateProfile();
  const generateWithAi = useGenerateWithAiAction(DIALOG_INTENT.CREATE_PROFILE);
  const uploadInput = useRef<HTMLInputElement>(null);
  const {
    register,
    control,
    getValues,
    setError,
    setValue,
    clearErrors,
    handleSubmit,
    formState: { errors },
  } = useForm<ProfileForm>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: {
      name: draft?.name ?? '',
      organizationIds: draft?.organizationIds ?? [],
      payload: draft?.payload ?? '',
      incidentRule: draft?.incidentRule ?? defaults,
    },
  });

  useEffect(() => registerProfileFileReader(() => getValues('payload')), [getValues]);

  async function createProfile(values: ProfileForm) {
    try {
      const { id } = await create.mutateAsync(values);
      toast({ title: 'Configuration profile saved', variant: 'success' });
      router.replace(routes.monitoring.profile(id));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to save the profile.';
      const validationMessage = message.toLowerCase();
      if (validationMessage.includes('profile with this name')) {
        setError('name', { message }, { shouldFocus: true });
        return;
      }
      if (/syncml|bitlocker|locuri|xml/i.test(message)) {
        setError('payload', { message }, { shouldFocus: true });
        return;
      }
      setError('root', { message });
      toast({ title: 'Could not save the profile', description: message, variant: 'destructive' });
    }
  }

  const save = useProfileSubmit(handleSubmit, createProfile);

  const upload = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.xml')) {
      setError('payload', { message: 'Select an .xml file.' });
      return;
    }
    try {
      const bytes = await file.arrayBuffer();
      const payload = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
      clearErrors('payload');
      setValue('payload', payload, { shouldDirty: true, shouldValidate: true });
    } catch {
      setError('payload', { message: 'Could not read the XML file as UTF-8.' });
    }
  };

  return (
    <PageLayout
      title="New Configuration Profile"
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
        { label: 'Cancel', variant: 'outline', onClick: () => router.push(profileList) },
        { label: 'Save Profile', variant: 'accent', onClick: () => save(), disabled: create.isPending },
      ]}
      backButton={{ label: 'Configuration Profiles', onClick: () => router.push(profileList) }}
    >
      <form onSubmit={save} className="flex flex-col gap-[var(--spacing-system-l)]">
        <button type="submit" hidden disabled={create.isPending} aria-label="Save Profile" />
        <Input label="Name" labelVariant="large" error={errors.name?.message} {...register('name')} />
        <Controller
          name="organizationIds"
          control={control}
          render={({ field }) => (
            <ProfileCustomersField
              value={field.value}
              onChange={field.onChange}
              error={errors.organizationIds?.message}
            />
          )}
        />
        <section className="flex flex-col gap-[var(--spacing-system-s)]">
          <div className="flex items-center justify-between">
            <h2 className="uppercase text-h5">Profile file</h2>
            <Button type="button" variant="outline" onClick={() => uploadInput.current?.click()}>
              Upload .xml
            </Button>
            <input
              ref={uploadInput}
              hidden
              type="file"
              accept=".xml,text/xml,application/xml"
              onChange={event => {
                const input = event.currentTarget;
                const file = input.files?.[0];
                input.value = '';
                if (file) void upload(file);
              }}
            />
          </div>
          <Textarea
            label="File content"
            rows={4}
            labelVariant="large"
            className="font-[family-name:var(--font-azeret-mono)]"
            error={errors.payload?.message}
            {...register('payload')}
          />
          <p className="text-ods-text-secondary text-h6">
            Use Windows SyncML Replace or Add items with a setting LocURI and a value. Manage BitLocker in Disk
            encryption.
          </p>
        </section>
        <section className="flex flex-col gap-[var(--spacing-system-s)]">
          <h2 className="uppercase text-h5">When a PC refuses it</h2>
          <p className="text-ods-text-secondary text-h6">
            Filled in from Incident Defaults. You can change it for this profile.
          </p>
          <Controller
            name="incidentRule"
            control={control}
            render={({ field }) => <ProfileIncidentFields rule={field.value} onChange={field.onChange} />}
          />
        </section>
        {errors.root?.message && (
          <p role="alert" className="text-ods-error">
            {errors.root.message}
          </p>
        )}
      </form>
    </PageLayout>
  );
}
