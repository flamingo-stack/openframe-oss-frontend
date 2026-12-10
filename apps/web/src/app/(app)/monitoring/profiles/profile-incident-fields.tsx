'use client';

import {
  Card,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { INCIDENT_SEVERITY_LABELS } from '@/app/(app)/incidents/utils/incident-labels';
import { MdmProfileSeverity } from '@/generated/schema-enums';
import { type ProfileIncidentRule, profileRuleSchema } from './profile-contract';
import { ProfileRuleSwitch } from './profile-rule-switch';
import { ProfileTicketFields } from './profile-ticket-fields';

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
