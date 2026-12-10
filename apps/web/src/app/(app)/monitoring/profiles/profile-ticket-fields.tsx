'use client';

import {
  Autocomplete,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useAssigneeOptions } from '@/app/(app)/tickets/hooks/use-assignee-options';
import { useTicketStatusesQuery } from '@/app/(app)/tickets/statuses/hooks/use-ticket-statuses-query';
import { TICKET_STATUS_KIND } from '@/app/(app)/tickets/utils/ticket-statistics';
import { ensureGlobalIdForType, rawIdOfType } from '@/lib/relay-id';
import { findTicketStatus, getTicketStatusId, type ProfileIncidentRule } from './profile-contract';

export function ProfileTicketFields({
  rule,
  onChange,
}: {
  rule: ProfileIncidentRule;
  onChange: (rule: ProfileIncidentRule) => void;
}) {
  const ticketStatuses = useTicketStatusesQuery();
  // The statuses a ticket can be created in, as the ticket form offers them: the custom ones and Tech Required.
  const initialStatuses = (ticketStatuses.data?.snapshot ?? []).filter(
    status => !status.isSystem || status.kind === TICKET_STATUS_KIND.TECH_REQUIRED,
  );
  const savedStatusId = rule.ticketStatusId;
  const matchingStatus = findTicketStatus(initialStatuses, savedStatusId);
  const savedStatusUnavailable = Boolean(ticketStatuses.data && savedStatusId && !matchingStatus);
  const statusId = savedStatusUnavailable
    ? null
    : getTicketStatusId(matchingStatus ? matchingStatus.id : null, initialStatuses);
  const assignees = useAssigneeOptions({ selectedIds: [rule.ticketAssigneeId] });

  return (
    <div className="grid gap-[var(--spacing-system-m)] content-md:grid-cols-[repeat(2,minmax(0,240px))]">
      <Select
        value={statusId ?? ''}
        onValueChange={ticketStatusId => onChange({ ...rule, ticketStatusId })}
        disabled={ticketStatuses.isPending || ticketStatuses.isError}
      >
        <SelectTrigger label="Default Status" labelVariant="large" className="w-full">
          <SelectValue placeholder={savedStatusUnavailable ? 'Choose an open status' : 'Tech Required'} />
        </SelectTrigger>
        <SelectContent>
          {initialStatuses.map(status => (
            <SelectItem key={status.id} value={status.id}>
              {status.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Autocomplete
        label="Default Assignee"
        labelVariant="large"
        placeholder="Select Assignee"
        options={assignees.options}
        value={rule.ticketAssigneeId && rawIdOfType('User', rule.ticketAssigneeId)}
        onChange={id => onChange({ ...rule, ticketAssigneeId: id ? ensureGlobalIdForType('User', id) : null })}
        onSearchChange={assignees.onSearchChange}
        loading={assignees.isLoading}
        showClearAll
      />
    </div>
  );
}
