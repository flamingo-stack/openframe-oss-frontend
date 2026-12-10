'use client';

import { useTicketStatusesQuery } from '@/app/(app)/tickets/statuses/hooks/use-ticket-statuses-query';
import { InfoCell } from '@/app/components/shared/info-cell';
import { useHydrated } from '@/app/hooks/use-hydrated';
import { useUsersById } from '@/app/hooks/use-users-by-id';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { pluralNoun } from '@/lib/pluralize';
import { rawIdOf } from '@/lib/relay-id';
import { DetailPanel } from './detail-panel';
import { DetailRow } from './detail-row';
import { ProfileAddedValue } from './profile-added-value';
import { profileIncidentSummary, profileTicketSummary } from './profile-contract';
import { readProfileSettings, settingName } from './profile-settings';
import type { Profile } from './use-profiles';

function useTicketSummary(profile: Profile | null): string | null {
  const rule = profile?.incidentRule;
  const ticketsOn = !!rule && rule.createIncident && rule.createTicket;
  const statuses = useTicketStatusesQuery({ enabled: ticketsOn });
  const { users } = useUsersById(ticketsOn ? [rule.ticketAssigneeId] : []);
  if (!rule) return null;
  if (!ticketsOn) return profileTicketSummary(rule);
  const status = statuses.data?.snapshot.find(
    entry => rule.ticketStatusId && rawIdOf(entry.id) === rawIdOf(rule.ticketStatusId),
  );
  const assignee = rule.ticketAssigneeId ? users.get(rawIdOf(rule.ticketAssigneeId)) : undefined;
  return profileTicketSummary(rule, { status: status?.name ?? null, assignee: assignee?.name ?? null });
}

/** The profile's details panel; with no profile (it is being read) each value is a bar in the page's loading scope. */
export function ProfileMetadata({ profile }: { profile: Profile | null }) {
  const hydrated = useHydrated();
  const values = new Map(
    (hydrated && profile ? readProfileSettings(profile.payload) : []).map(s => [s.locUri, s.value]),
  );
  const settings = (profile?.locUris ?? []).map(uri => {
    const value = values.get(uri);
    return value === undefined ? settingName(uri) : `${settingName(uri)} = ${value}`;
  });
  const ticket = useTicketSummary(profile);

  return (
    <DetailPanel>
      <DetailRow>
        <InfoCell value={profile && (hydrated ? <ProfileAddedValue profile={profile} /> : EMPTY_VALUE)} label="Added" />
        <InfoCell value="Windows SyncML (.xml)" label="Format" />
        <InfoCell
          value={profile && settings.join(', ')}
          label={profile ? pluralNoun(settings.length, 'Setting') : 'Settings'}
        />
      </DetailRow>
      <div className="border-b border-ods-border px-[var(--spacing-system-m)] py-[var(--spacing-system-s)]">
        <InfoCell
          value={profile && <span className="break-all">{profile.locUris.join(', ')}</span>}
          label="Path on the device"
        />
      </div>
      <DetailRow>
        <InfoCell value={profile && profileIncidentSummary(profile.incidentRule)} label="Incident" />
        <InfoCell value={ticket} label="Ticket" />
      </DetailRow>
    </DetailPanel>
  );
}
