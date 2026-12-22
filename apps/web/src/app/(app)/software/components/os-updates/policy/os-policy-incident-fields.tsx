'use no memo';
'use client';

import { type Control, Controller, useController, useWatch } from 'react-hook-form';
import { ProfileTicketFields } from '@/app/(app)/monitoring/profiles/profile-ticket-fields';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { INCIDENT_GROUPS_FLAG } from '@/lib/feature-flags';
import { INCIDENT_COPY } from '../shared/incident-settings';
import { SwitchCard } from '../shared/switch-card';
import { SEVERITY_OPTIONS } from './os-policy-options';
import type { OsPolicyFormValues } from './os-policy-schema';
import { OsPolicySection } from './os-policy-section';
import { OsPolicySelect } from './os-policy-select';

const HINT =
  'If a device runs worse after an update (more app crashes, blue screens or unexpected shutdowns), you get an Unstable after update notification, not an incident. Changes here apply to new incidents only.';

interface OsPolicyIncidentFieldsProps {
  control: Control<OsPolicyFormValues>;
  disabled: boolean;
}

/**
 * When an Update Goes Wrong (design P2c): whether a failure opens an incident, how severe, and a ticket with it. Only
 * where incidents are grouped (`incident-groups`): elsewhere a policy opens neither, so the section is not drawn and
 * the stored values are kept as they are. Drawn while the flag is unanswered: the form is still loading then, and its
 * skeleton keeps the section's place (every tenant OS patching is on for groups its incidents today).
 */
export function OsPolicyIncidentFields({ control, disabled }: OsPolicyIncidentFieldsProps) {
  const createIncident = useWatch({ control, name: 'createIncident' });
  const createTicket = useWatch({ control, name: 'createTicket' });
  if (useFeatureFlagGate(INCIDENT_GROUPS_FLAG) === 'off') return null;
  return (
    <OsPolicySection title="When an Update Goes Wrong" hint={HINT}>
      <div className="flex flex-col gap-[var(--spacing-system-m)] rounded-md border border-ods-border p-[var(--spacing-system-m)]">
        <Controller
          name="createIncident"
          control={control}
          render={({ field }) => (
            <SwitchCard
              checked={field.value}
              onCheckedChange={field.onChange}
              disabled={disabled}
              label={INCIDENT_COPY.createIncident.label}
              description={INCIDENT_COPY.createIncident.description}
            />
          )}
        />
        {createIncident && (
          <>
            <div className="content-md:w-1/3">
              <OsPolicySelect
                control={control}
                name="severity"
                label={INCIDENT_COPY.severity}
                options={SEVERITY_OPTIONS}
                disabled={disabled}
              />
            </div>
            <hr className="border-ods-border" />
            <Controller
              name="createTicket"
              control={control}
              render={({ field }) => (
                <SwitchCard
                  checked={field.value}
                  onCheckedChange={field.onChange}
                  disabled={disabled}
                  label={INCIDENT_COPY.createTicket.label}
                  description={INCIDENT_COPY.createTicket.description}
                />
              )}
            />
            {createTicket && <OsPolicyTicketFields control={control} disabled={disabled} />}
          </>
        )}
      </div>
    </OsPolicySection>
  );
}

/** Default Status and Default Assignee of the policy's tickets (design P2c), the same two the Windows profiles have. */
function OsPolicyTicketFields({ control, disabled }: OsPolicyIncidentFieldsProps) {
  const { field: status } = useController({ control, name: 'ticketStatusId' });
  const { field: assignee } = useController({ control, name: 'ticketAssigneeId' });
  return (
    <ProfileTicketFields
      rule={{ ticketStatusId: status.value, ticketAssigneeId: assignee.value }}
      onChange={next => {
        if (next.ticketStatusId !== status.value) status.onChange(next.ticketStatusId);
        if (next.ticketAssigneeId !== assignee.value) assignee.onChange(next.ticketAssigneeId);
      }}
      disabled={disabled}
    />
  );
}
