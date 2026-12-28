'use client';

import { useTicketStatusesQuery } from '@/app/(app)/tickets/statuses/hooks/use-ticket-statuses-query';
import { InfoCell } from '@/app/components/shared/info-cell';
import { useHydrated } from '@/app/hooks/use-hydrated';
import { nameWithoutAccess } from '@/app/hooks/use-people-access';
import { useUsersById } from '@/app/hooks/use-users-by-id';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { pluralNoun } from '@/lib/pluralize';
import { rawIdOfType } from '@/lib/relay-id';
import { useAuthStore } from '@/stores';
import { DetailPanel } from './detail-panel';
import { DetailRow } from './detail-row';
import { DetailText } from './detail-text';
import { ProfileAddedValue } from './profile-added-value';
import {
  findTicketStatus,
  getTicketStatusId,
  opensTickets,
  profileIncidentSummary,
  profileTicketSummary,
} from './profile-contract';
import type { Profile } from './profile-record';
import { readProfileSettings, settingName } from './profile-settings';

function useTicketSummary(profile: Profile | null): string | null {
  const rule = profile?.incidentRule;
  const ticketsOn = !!rule && opensTickets(rule);
  const statuses = useTicketStatusesQuery({ enabled: ticketsOn });
  const assignees = useUsersById(ticketsOn ? [rule.ticketAssigneeId] : []);
  const signedIn = useAuthStore(state => state.user);
  if (!rule) return null;
  if (!ticketsOn) return profileTicketSummary(rule);
  // A bar until the names are read: "Unassigned" before the assignee arrives would be wrong.
  if (statuses.isPending || (rule.ticketAssigneeId && assignees.isLoading)) return null;
  const snapshot = statuses.data?.snapshot ?? [];
  // No status is the workspace's Tech Required, as the form shows it.
  const statusId = getTicketStatusId(rule.ticketStatusId ?? null, snapshot);
  const status = findTicketStatus(snapshot, statusId);
  const assigneeId = rule.ticketAssigneeId ? rawIdOfType('User', rule.ticketAssigneeId) : null;
  const assignee = assigneeId ? assignees.users.get(assigneeId)?.name : undefined;
  // Refused is not "Unassigned" (RBAC): the rule has an assignee this person may not look up.
  const hidden = assigneeId && assignees.refused ? nameWithoutAccess(assigneeId, signedIn) : null;
  return profileTicketSummary(rule, { status: status?.name ?? null, assignee: assignee ?? hidden });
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
        <InfoCell value={profile && <DetailText>Windows SyncML (.xml)</DetailText>} label="Format" />
        <InfoCell
          value={profile && settings.join(', ')}
          label={profile ? pluralNoun(settings.length, 'Setting') : 'Settings'}
        />
      </DetailRow>
      <div className="border-b border-ods-border px-[var(--spacing-system-m)] py-[var(--spacing-system-s)]">
        <InfoCell value={profile && <DetailText>{profile.locUris.join(', ')}</DetailText>} label="Path on the device" />
      </div>
      <DetailRow>
        <InfoCell value={profile && profileIncidentSummary(profile.incidentRule)} label="Incident" />
        <InfoCell value={ticket} label="Ticket" />
      </DetailRow>
    </DetailPanel>
  );
}
