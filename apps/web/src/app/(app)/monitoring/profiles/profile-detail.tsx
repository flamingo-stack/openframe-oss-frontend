'use client';

import { PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { MDM_PROFILE_CONTEXT_KIND } from '@/app/(app)/mingo/context/context-types';
import { useTrackOpenView } from '@/app/(app)/mingo/context/use-track-open-view';
import { useTicketStatusesQuery } from '@/app/(app)/tickets/statuses/hooks/use-ticket-statuses-query';
import { SectionLoadError } from '@/app/components/shared';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { InfoCell } from '@/app/components/shared/info-cell';
import { useHydrated } from '@/app/hooks/use-hydrated';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { useUsersById } from '@/app/hooks/use-users-by-id';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDate } from '@/lib/format-date';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { pluralNoun } from '@/lib/pluralize';
import { rawIdOf } from '@/lib/relay-id';
import { routes } from '@/lib/routes';
import { DetailPanel, DetailRow } from './detail-panel';
import { profileIncidentSummary, profileTicketSummary } from './profile-contract';
import { ProfileDeviceResults } from './profile-device-results';
import { profileDeviceTotal } from './profile-metrics';
import { readProfileSettings } from './profile-settings';
import { type Profile, useDeleteProfile, useProfile } from './use-profiles';

export function ProfileDetail({ id }: { id: string }) {
  const query = useProfile(id);
  const back = useSafeBack(routes.monitoring.profiles);
  useTrackOpenView(query.data ? { type: MDM_PROFILE_CONTEXT_KIND, id: query.data.id, label: query.data.name } : null, {
    loading: query.isPending,
  });

  if (query.data) return <ProfileDetailContent key={id} profile={query.data} />;

  return (
    <PageLayout title="Configuration Profile" backButton={{ label: 'Configuration Profiles', onClick: back }}>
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

/** A LocURI's setting name: its last segment (`…/Experience/AllowWindowsSpotlight` → `AllowWindowsSpotlight`). */
export function settingName(locUri: string): string {
  return locUri.split('/').at(-1) || locUri;
}

/** "11/23/26 by Kai Novak", the name linking to the employee; the date alone when the author is not a known user. */
function AddedValue({ profile }: { profile: Profile }) {
  const { users } = useUsersById([profile.createdBy]);
  const author = profile.createdBy ? users.get(rawIdOf(profile.createdBy)) : undefined;
  const date = formatDate(profile.createdAt);
  if (!author) return date;
  return (
    <Link
      href={routes.settings.employeeDetails(author.rawId)}
      className="text-ods-text-primary underline hover:text-ods-accent"
    >
      {date} by {author.name}
    </Link>
  );
}

function useTicketSummary(profile: Profile): string {
  const rule = profile.incidentRule;
  const ticketsOn = rule.createIncident && rule.createTicket;
  const statuses = useTicketStatusesQuery({ enabled: ticketsOn });
  const { users } = useUsersById(ticketsOn ? [rule.ticketAssigneeId] : []);
  if (!ticketsOn) return profileTicketSummary(rule);
  const status = statuses.data?.snapshot.find(
    entry => rule.ticketStatusId && rawIdOf(entry.id) === rawIdOf(rule.ticketStatusId),
  );
  const assignee = rule.ticketAssigneeId ? users.get(rawIdOf(rule.ticketAssigneeId)) : undefined;
  return profileTicketSummary(rule, { status: status?.name ?? null, assignee: assignee?.name ?? null });
}

function ProfileMetadata({ profile }: { profile: Profile }) {
  const hydrated = useHydrated();
  const values = new Map((hydrated ? readProfileSettings(profile.payload) : []).map(s => [s.locUri, s.value]));
  const settings = profile.locUris.map(uri => {
    const value = values.get(uri);
    return value === undefined ? settingName(uri) : `${settingName(uri)} = ${value}`;
  });
  const ticket = useTicketSummary(profile);

  return (
    <DetailPanel>
      <DetailRow>
        <InfoCell value={hydrated ? <AddedValue profile={profile} /> : EMPTY_VALUE} label="Added" />
        <InfoCell value="Windows SyncML (.xml)" label="Format" />
        <InfoCell value={settings.join(', ')} label={pluralNoun(settings.length, 'Setting')} />
      </DetailRow>
      <div className="border-b border-ods-border px-[var(--spacing-system-m)] py-[var(--spacing-system-s)]">
        <InfoCell value={<span className="break-all">{profile.locUris.join(', ')}</span>} label="Path on the device" />
      </div>
      <DetailRow>
        <InfoCell value={profileIncidentSummary(profile.incidentRule)} label="Incident" />
        <InfoCell value={ticket} label="Ticket" />
      </DetailRow>
    </DetailPanel>
  );
}

function deleteDescription(name: string, devices: number): string {
  if (!devices) return `No device has received "${name}" yet: deleting it changes nothing on a device.`;
  return `OpenFrame asks ${devices} ${pluralNoun(devices, 'device')} to delete the setting at their next check-in. Windows removes it where it can; some settings keep their last value but are no longer enforced.`;
}

function ProfileDetailContent({ profile }: { profile: Profile }) {
  const router = useRouter();
  const back = useSafeBack(routes.monitoring.profiles);
  const { toast } = useToast();
  const remove = useDeleteProfile();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const deviceTotal = profileDeviceTotal(profile);

  async function deleteProfile() {
    try {
      await remove.mutateAsync(profile.id);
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
    <PageLayout
      title={profile.name}
      backButton={{ label: 'Configuration Profiles', onClick: back }}
      actions={[
        { label: 'Edit Profile', variant: 'outline', href: routes.monitoring.profileEdit(profile.id) },
        { label: 'Delete Profile', variant: 'outline', onClick: () => setConfirmDelete(true) },
      ]}
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
    >
      <ProfileMetadata profile={profile} />
      <ProfileDeviceResults profileId={profile.id} deviceTotal={deviceTotal} />
      {confirmDelete && (
        <ConfirmDialog
          open
          onOpenChange={setConfirmDelete}
          title={`Delete “${profile.name}”?`}
          description={deleteDescription(profile.name, deviceTotal)}
          confirmLabel="Delete Profile"
          isPending={remove.isPending}
          onConfirm={deleteProfile}
        />
      )}
    </PageLayout>
  );
}
