'use client';
'use no memo';

import { Card, PageLayout, TruncateText } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { type ComponentProps, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { MDM_PROFILE_CONTEXT_KIND } from '@/app/(app)/mingo/context/context-types';
import { useTrackOpenView } from '@/app/(app)/mingo/context/use-track-open-view';
import { SectionLoadError } from '@/app/components/shared';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { useHydrated } from '@/app/hooks/use-hydrated';
import { formatDate } from '@/lib/format-date';
import { pluralNoun } from '@/lib/pluralize';
import {
  type ProfileAssignment,
  profileAssignmentSchema,
  type ProfileIncidentRule,
  profileRuleSchema,
} from './profile-contract';
import { ProfileDeviceResults } from './profile-device-results';
import { ProfileCustomersField, ProfileIncidentFields } from './profile-fields';
import { ProfileSettingList } from './profile-setting-list';
import { readProfileSettings } from './profile-settings';
import { PROFILES_HREF } from './profiles-list';
import { useProfileSubmit } from './use-profile-submit';
import { type Profile, useDeleteProfile, useProfile, useProfileCustomers, useUpdateProfile } from './use-profiles';

const DOWNLOAD_URL_REVOKE_DELAY_MS = 1000;

export function ProfileDetail({ id }: { id: string }) {
  const query = useProfile(id);
  const router = useRouter();
  const rule = profileRuleSchema.safeParse(query.data?.incidentRule);
  useTrackOpenView(query.data ? { type: MDM_PROFILE_CONTEXT_KIND, id: query.data.id, label: query.data.name } : null, {
    loading: query.isPending,
  });

  if (query.data && rule.success)
    return <ProfileDetailContent key={id} profile={query.data} incidentRule={rule.data} />;

  return (
    <PageLayout
      title="Configuration Profile"
      backButton={{ label: 'Configuration Profiles', onClick: () => router.push(PROFILES_HREF) }}
    >
      {query.isPending ? (
        <p role="status">Loading configuration profile…</p>
      ) : (
        <SectionLoadError
          message={query.isError ? "Couldn't load the configuration profile." : 'Configuration profile unavailable.'}
          onRetry={() => void query.refetch()}
        />
      )}
    </PageLayout>
  );
}

function downloadProfile(profile: Profile) {
  const url = URL.createObjectURL(new Blob([profile.payload], { type: 'application/xml;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  const fileName = profile.name.replaceAll('/', '_').replaceAll('\\', '_');
  link.download = `${fileName}.xml`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_REVOKE_DELAY_MS);
}

function summarizeCustomers(total: number, names: string[]): string {
  const remaining = total - names.length;
  if (remaining <= 0) return names.join(', ');
  return [...names, `${remaining} ${pluralNoun(remaining, 'customer')}`].join(', ');
}

function ProfileMetadata({ profile }: { profile: Profile }) {
  const customers = useProfileCustomers(profile.organizationIds);
  const hydrated = useHydrated();
  const settings = useMemo(() => (hydrated ? readProfileSettings(profile.payload) : []), [hydrated, profile.payload]);
  const customerNames = customers.data?.map(customer => customer.label) ?? [];
  const customerSummary = summarizeCustomers(profile.organizationIds.length, customerNames);
  const metadata = [
    { label: 'Customers', value: customerSummary || '—' },
    { label: 'Added', value: hydrated ? formatDate(profile.createdAt) : '—' },
    { label: 'Format', value: 'Windows SyncML (.xml)' },
    { label: 'Settings', value: profile.locUris.map(uri => uri.split('/').at(-1) || uri).join(', ') || '—' },
  ];

  return (
    <Card variant="panel" className="p-[var(--spacing-system-m)]">
      <dl className="grid grid-cols-2 gap-[var(--spacing-system-m)] content-lg:grid-cols-4">
        {metadata.map(item => (
          <div key={item.label}>
            <dt className="text-ods-text-secondary text-h6">{item.label}</dt>
            <dd className="text-h4">
              <TruncateText>{item.value}</TruncateText>
            </dd>
          </div>
        ))}
      </dl>
      {settings.length > 0 && (
        <section
          aria-label="Profile setting values"
          className="mt-[var(--spacing-system-m)] border-t border-ods-border pt-[var(--spacing-system-s)]"
        >
          <ProfileSettingList settings={settings} />
        </section>
      )}
    </Card>
  );
}

function ProfileDetailContent({ profile, incidentRule }: { profile: Profile; incidentRule: ProfileIncidentRule }) {
  const router = useRouter();
  const { toast } = useToast();
  const update = useUpdateProfile();
  const remove = useDeleteProfile();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [editing, setEditing] = useState(false);
  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<ProfileAssignment>({
    resolver: zodResolver(profileAssignmentSchema),
    values: { organizationIds: [...profile.organizationIds], incidentRule },
    resetOptions: { keepDirtyValues: true },
  });

  function finishEditing(values: ProfileAssignment) {
    reset(values, { keepDirtyValues: false });
    setEditing(false);
  }

  function cancelEditing() {
    finishEditing({ organizationIds: [...profile.organizationIds], incidentRule });
  }

  async function updateProfile(values: ProfileAssignment) {
    try {
      await update.mutateAsync({ id: profile.id, ...values });
      finishEditing(values);
      toast({ title: 'Configuration profile updated', variant: 'success' });
    } catch (error) {
      toast({
        title: 'Could not save the profile',
        description: error instanceof Error ? error.message : undefined,
        variant: 'destructive',
      });
    }
  }

  const save = useProfileSubmit(handleSubmit, updateProfile);

  async function removeProfile() {
    try {
      await remove.mutateAsync(profile.id);
      setConfirmRemove(false);
      toast({ title: 'Configuration profile removed', variant: 'success' });
      router.replace(PROFILES_HREF);
    } catch (error) {
      toast({
        title: 'Could not remove the profile',
        description: error instanceof Error ? error.message : undefined,
        variant: 'destructive',
      });
    }
  }

  function profileActions(): ComponentProps<typeof PageLayout>['actions'] {
    if (editing || isDirty) {
      return [
        { label: 'Cancel', variant: 'outline', disabled: update.isPending, onClick: cancelEditing },
        { label: 'Save Changes', variant: 'accent', disabled: update.isPending, onClick: () => save() },
      ];
    }
    return [
      { label: 'Download .xml', variant: 'outline', onClick: () => downloadProfile(profile) },
      { label: 'Edit Customers', variant: 'outline', onClick: () => setEditing(true) },
      { label: 'Remove Profile', variant: 'outline', onClick: () => setConfirmRemove(true) },
    ];
  }

  return (
    <PageLayout
      title={profile.name}
      subtitle="Configuration profile applied to Windows PCs over MDM."
      backButton={{ label: 'Configuration Profiles', onClick: () => router.push(PROFILES_HREF) }}
      actions={profileActions()}
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
    >
      <ProfileMetadata profile={profile} />
      <form className="flex flex-col gap-[var(--spacing-system-m)]" onSubmit={save}>
        <button type="submit" hidden disabled={update.isPending || (!editing && !isDirty)} aria-label="Save Changes" />
        {editing && (
          <Controller
            name="organizationIds"
            control={control}
            render={({ field }) => (
              <ProfileCustomersField
                value={field.value}
                onChange={field.onChange}
                error={errors.organizationIds?.message}
                disabled={update.isPending}
              />
            )}
          />
        )}
        <h2 className="uppercase text-h5">When a PC refuses it</h2>
        <p className="text-ods-text-secondary text-h6">
          For this profile only. Changes apply to new incidents. Open incidents keep their severity and ticket.
        </p>
        <Controller
          name="incidentRule"
          control={control}
          render={({ field }) => (
            <ProfileIncidentFields rule={field.value} onChange={field.onChange} disabled={update.isPending} />
          )}
        />
      </form>
      <ProfileDeviceResults profileId={profile.id} />
      {confirmRemove && (
        <ConfirmDialog
          open
          onOpenChange={setConfirmRemove}
          title="Remove Configuration Profile?"
          description={
            <>
              Remove <strong>{profile.name}</strong> from its assigned devices. Windows may retain the last value for
              some settings.
            </>
          }
          confirmLabel="Remove Profile"
          isPending={remove.isPending}
          onConfirm={removeProfile}
        />
      )}
    </PageLayout>
  );
}
