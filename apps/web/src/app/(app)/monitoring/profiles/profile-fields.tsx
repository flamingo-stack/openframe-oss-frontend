'use client';

import {
  Autocomplete,
  Card,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useId, useState } from 'react';
import { INCIDENT_SEVERITY_LABELS } from '@/app/(app)/incidents/utils/incident-labels';
import { useAssigneeOptions } from '@/app/(app)/tickets/hooks/use-assignee-options';
import { type AvatarOption, useOrganizationOptions } from '@/app/(app)/tickets/hooks/use-ticket-options';
import { useTicketStatusesQuery } from '@/app/(app)/tickets/statuses/hooks/use-ticket-statuses-query';
import { TICKET_STATUS_KIND } from '@/app/(app)/tickets/utils/ticket-statistics';
import { OrgAvatar } from '@/app/components/shared';
import { MdmProfileSeverity } from '@/generated/schema-enums';
import { pluralNoun } from '@/lib/pluralize';
import { ensureGlobalIdForType, rawIdOfType } from '@/lib/relay-id';
import { getTicketStatusId, type ProfileIncidentRule, profileRuleSchema } from './profile-contract';
import { useProfileCustomerDeviceCounts, useProfileCustomers } from './use-profiles';

const CUSTOMER_SEARCH_DEBOUNCE_MS = 300;

function deviceCountDescription(count: number | null | undefined): string | undefined {
  if (count == null) return undefined;
  return `${count} ${pluralNoun(count, 'device')} in MDM`;
}

export function ProfileCustomersField({
  value,
  onChange,
  error,
  disabled,
  help,
}: {
  value: string[];
  onChange: (value: string[]) => void;
  error?: string;
  disabled?: boolean;
  help: string;
}) {
  const [search, setSearch] = useState('');
  const { options, isLoading } = useOrganizationOptions(useDebounce(search, CUSTOMER_SEARCH_DEBOUNCE_MS));
  const selected = useProfileCustomers(value);
  const knownOptions = new Map<string, AvatarOption>((selected.data ?? []).map(option => [option.value, option]));
  for (const option of options) knownOptions.set(option.value, option);
  const counts = useProfileCustomerDeviceCounts([...knownOptions.keys()]);
  return (
    <div className="flex flex-col gap-[var(--spacing-system-xs)]">
      <Autocomplete
        multiple
        label="Customers"
        labelVariant="large"
        placeholder="Select Customers"
        options={Array.from(knownOptions.values(), option => {
          const count = counts.data?.get(option.value);
          return {
            ...option,
            icon: <OrgAvatar name={option.label} imageUrl={option.imageUrl} />,
            description: deviceCountDescription(count),
          };
        })}
        value={value}
        onChange={onChange}
        onSearchChange={setSearch}
        disabled={disabled}
        loading={isLoading || (value.length > 0 && selected.isPending)}
        invalid={Boolean(error)}
      />
      {error && (
        <p role="alert" className="text-ods-error text-h6">
          {error}
        </p>
      )}
      <p className="text-ods-text-secondary text-h6">{help}</p>
    </div>
  );
}

function ProfileRuleSwitch({
  title,
  description,
  checked,
  onChange,
  disabled,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-[var(--spacing-system-s)] rounded-md border border-ods-border p-[var(--spacing-system-s)]">
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} />
      <div>
        <Label htmlFor={id} className="text-h4">
          {title}
        </Label>
        <p className="text-ods-text-secondary text-h6">{description}</p>
      </div>
    </div>
  );
}

export function ProfileIncidentFields({
  rule,
  onChange,
  disabled,
}: {
  rule: ProfileIncidentRule;
  onChange: (rule: ProfileIncidentRule) => void;
  disabled?: boolean;
}) {
  const incidentSettingsDisabled = disabled || !rule.createIncident;
  return (
    <Card variant="panel" className="flex flex-col gap-[var(--spacing-system-m)] p-[var(--spacing-system-m)]">
      <ProfileRuleSwitch
        title="Create an incident"
        description="A device that refuses the profile opens a Profile failed incident on that device. It resolves itself once the device reports the profile Verified."
        checked={rule.createIncident}
        onChange={createIncident =>
          onChange({ ...rule, createIncident, createTicket: createIncident && rule.createTicket })
        }
        disabled={disabled}
      />
      <Select
        value={rule.severity}
        onValueChange={value => onChange({ ...rule, severity: profileRuleSchema.shape.severity.parse(value) })}
        disabled={incidentSettingsDisabled}
      >
        <SelectTrigger label="Severity" labelVariant="large" className="w-full content-md:w-60">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.values(MdmProfileSeverity).map(severity => (
            <SelectItem key={severity} value={severity}>
              {INCIDENT_SEVERITY_LABELS[severity]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <hr className="border-ods-border" />
      <ProfileRuleSwitch
        title="Create a ticket"
        description="Each new incident also files a ticket for the device’s customer, linked to the incident."
        checked={rule.createIncident && rule.createTicket}
        onChange={createTicket => onChange({ ...rule, createTicket })}
        disabled={incidentSettingsDisabled}
      />
      {rule.createIncident && rule.createTicket && (
        <ProfileTicketFields rule={rule} onChange={onChange} disabled={disabled} />
      )}
    </Card>
  );
}

function ProfileTicketFields({
  rule,
  onChange,
  disabled,
}: {
  rule: ProfileIncidentRule;
  onChange: (rule: ProfileIncidentRule) => void;
  disabled?: boolean;
}) {
  const ticketStatuses = useTicketStatusesQuery();
  const initialStatuses = (ticketStatuses.data?.snapshot ?? []).filter(
    status => status.kind === TICKET_STATUS_KIND.TECH_REQUIRED || status.kind === TICKET_STATUS_KIND.CUSTOM,
  );
  const savedStatusId = rule.ticketStatusId;
  const matchingStatus =
    savedStatusId &&
    initialStatuses.find(
      status =>
        rawIdOfType('TicketStatusDefinition', status.id) === rawIdOfType('TicketStatusDefinition', savedStatusId),
    );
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
        disabled={disabled || ticketStatuses.isPending || ticketStatuses.isError}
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
        disabled={disabled}
        loading={assignees.isLoading}
        showClearAll
      />
    </div>
  );
}
