'use client';

import {
  type ActionRequirement,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ReactNode, useId, useState } from 'react';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { InsightSeverity } from '@/generated/schema-enums';
import { IncidentSeverityTag } from '../components/incident-tags';
import { INCIDENT_SEVERITY_LABELS } from '../utils/incident-labels';
import type { AcknowledgementLasts, IncidentSettingsValues } from './incident-settings-fields';
import {
  ackLastsOptions,
  ackLastsValue,
  DEFAULT_TICKET_FROM,
  formatAckLasts,
  parseAckLastsValue,
  TICKET_FROM_SEVERITIES,
  ticketFromLine,
} from './incident-settings-labels';
import type { useIncidentSettingsActions } from './use-incident-settings-actions';

type Actions = ReturnType<typeof useIncidentSettingsActions>;

interface SettingsSectionProps {
  title: string;
  description: string;
  /** The section's controls beside its title: a customer's Use tenant defaults switch. */
  aside?: ReactNode;
  children: ReactNode;
}

/** A titled block of the settings: its name and what it sets on one row with its controls, the values under them. */
export function SettingsSection({ title, description, aside, children }: SettingsSectionProps) {
  return (
    <section className="flex flex-col gap-[var(--spacing-system-m)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-l)]">
      <div className="flex flex-col gap-[var(--spacing-system-s)] content-md:flex-row content-md:items-start content-md:justify-between">
        <div className="flex min-w-0 flex-col gap-[var(--spacing-system-xxs)]">
          <h3 className="text-ods-text-primary text-h3">{title}</h3>
          <p className="text-ods-text-secondary text-h6">{description}</p>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

interface SectionProps {
  /** Absent while the settings are read: the section draws its controls as skeletons. */
  settings?: IncidentSettingsValues;
  /** The values are inherited, the user may not change settings, or a save is on its way. */
  readOnly: boolean;
  /** Manage on Incidents (RBAC): unmet, each control carries the reason. */
  requires: ActionRequirement;
  actions: Actions;
}

/** The rows the section draws while it is read: every severity, the select a skeleton. */
const LOADING_LASTS: AcknowledgementLasts[] = Object.values(InsightSeverity).map(severity => ({
  severity,
  minutes: null,
}));

/** Every severity with how long an acknowledgement of it lasts; a change saves the whole section at once. */
export function ResponseTimesRows({ settings, readOnly, requires, actions }: SectionProps) {
  const [draft, setDraft] = useState<AcknowledgementLasts[] | null>(null);
  const lasts = draft ?? settings?.responseTimes.lasts ?? LOADING_LASTS;

  const change = (severity: InsightSeverity, minutes: number | null) => {
    const next = lasts.map(entry => (entry.severity === severity ? { severity, minutes } : entry));
    setDraft(next);
    actions.saveResponseTimes(
      next,
      `${INCIDENT_SEVERITY_LABELS[severity]}: an acknowledgement lasts ${formatAckLasts(minutes).toLowerCase()}`,
      { onSettled: () => setDraft(null) },
    );
  };

  return (
    <div className="flex flex-col">
      {lasts.map(({ severity, minutes }) => (
        <div
          key={severity}
          className="flex items-center justify-between gap-[var(--spacing-system-m)] border-b border-ods-border py-[var(--spacing-system-s)] last:border-b-0"
        >
          <IncidentSeverityTag severity={severity} />
          <RequirementTooltip requires={requires} className="w-[180px] shrink-0">
            <div className="w-[180px] shrink-0">
              <Select
                value={ackLastsValue(minutes)}
                onValueChange={value => change(severity, parseAckLastsValue(value))}
                disabled={readOnly || isUnmet(requires)}
              >
                <SelectTrigger
                  aria-label={`How long an acknowledgement of a ${INCIDENT_SEVERITY_LABELS[severity].toLowerCase()} incident lasts`}
                >
                  <SelectValue>{formatAckLasts(minutes)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {ackLastsOptions(minutes).map(option => (
                    <SelectItem key={ackLastsValue(option)} value={ackLastsValue(option)}>
                      {formatAckLasts(option)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </RequirementTooltip>
        </div>
      ))}
    </div>
  );
}

/** Whether a new incident opens a ticket by itself, and from which severity. */
export function TicketsControls({ settings, readOnly, requires, actions }: SectionProps) {
  const switchId = useId();
  // `undefined`: nothing on its way; `null`: turning Create a ticket off.
  const [draft, setDraft] = useState<InsightSeverity | null | undefined>(undefined);
  const minSeverity = draft === undefined ? (settings?.tickets.minSeverity ?? null) : draft;
  const on = minSeverity !== null;

  const save = (next: InsightSeverity | null, title: string) => {
    setDraft(next);
    actions.saveTickets(next, title, { onSettled: () => setDraft(undefined) });
  };

  return (
    <div className="flex flex-col gap-[var(--spacing-system-m)]">
      <div className="flex items-start gap-[var(--spacing-system-s)]">
        <RequirementTooltip requires={requires}>
          <Switch
            id={switchId}
            checked={on}
            disabled={readOnly || isUnmet(requires)}
            onCheckedChange={checked =>
              save(
                checked ? DEFAULT_TICKET_FROM : null,
                checked ? 'Create a ticket turned on' : 'Create a ticket turned off',
              )
            }
          />
        </RequirementTooltip>
        <label htmlFor={switchId} className="flex min-w-0 flex-col gap-[var(--spacing-system-xxs)]">
          <span className="text-ods-text-primary text-h4">Create a ticket</span>
          <span className="text-ods-text-secondary text-h6">
            {on
              ? `A new incident files a ticket for its customer, linked to the incident, for ${ticketFromLine(minSeverity)}.`
              : 'Off: a ticket is filed only with Create Ticket on an incident.'}
          </span>
        </label>
      </div>
      <RequirementTooltip requires={requires} className="content-md:w-[320px]">
        <div className="w-full content-md:w-[320px]">
          <Select
            value={minSeverity ?? DEFAULT_TICKET_FROM}
            onValueChange={value =>
              save(value as InsightSeverity, `Tickets for ${ticketFromLine(value as InsightSeverity)}`)
            }
            disabled={readOnly || !on || isUnmet(requires)}
          >
            <SelectTrigger label="From severity" labelVariant="large">
              <SelectValue>{INCIDENT_SEVERITY_LABELS[minSeverity ?? DEFAULT_TICKET_FROM]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {TICKET_FROM_SEVERITIES.map(severity => (
                <SelectItem key={severity} value={severity} description={ticketFromLine(severity)}>
                  {INCIDENT_SEVERITY_LABELS[severity]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </RequirementTooltip>
    </div>
  );
}
