'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  type ActionRequirement,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { incidentDefaultsSettingQuery as DefaultsQueryType } from '@/__generated__/incidentDefaultsSettingQuery.graphql';
import { ProfileTicketFields } from '@/app/(app)/monitoring/profiles/profile-ticket-fields';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { useRetryKey } from '@/app/components/shared/content-error-boundary';
import { useEveryCustomerRequirement } from '@/app/hooks/use-every-customer-requirement';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { INCIDENT_GROUPS_FLAG } from '@/lib/feature-flags';
import { SEVERITY_OPTIONS } from '../policy/os-policy-options';
import { OsPolicySection } from '../policy/os-policy-section';
import {
  DEFAULT_INCIDENT_SEVERITY,
  INCIDENT_COPY,
  type IncidentSettings,
  knownSeverity,
  readIncidentSettings,
} from '../shared/incident-settings';
import { SwitchCard } from '../shared/switch-card';
import { useIncidentDefaultsSetting } from './use-incident-defaults-setting';

const incidentDefaultsSettingQuery = graphql`
  query incidentDefaultsSettingQuery {
    osUpdateSettings {
      addNewDevicesAutomatically
      incidentDefaults {
        ...incidentSettings_settings
      }
    }
  }
`;

const TITLE = 'Incident Defaults';
const HINT = 'New policies start with these defaults. Existing policies keep their own.';

/**
 * Incident Defaults (design P1): what happens when an update goes wrong, for the policies made from now on (the New
 * Policy form and Turn On for All). Saved on each change, as "Auto-update all devices" is. Only where incidents are
 * grouped (`incident-groups`), as the policy form's incident fields: elsewhere no section and no query. Drawn while the
 * flag is unanswered, as the policy form's section is.
 */
export function IncidentDefaultsSetting({ loading }: { loading: boolean }) {
  if (useFeatureFlagGate(INCIDENT_GROUPS_FLAG) === 'off') return null;
  return (
    <LoadingSuspense live gated={loading} label="Loading the incident defaults">
      <IncidentDefaultsReader />
    </LoadingSuspense>
  );
}

function IncidentDefaultsReader() {
  if (useLoadingScope()) return <IncidentDefaultsCard value={null} onChange={() => {}} disabled />;
  return <IncidentDefaultsControls />;
}

function IncidentDefaultsControls() {
  const data = useLazyLoadQuery<DefaultsQueryType>(
    incidentDefaultsSettingQuery,
    {},
    { fetchPolicy: 'store-and-network', fetchKey: useRetryKey() },
  );
  const { save, saving } = useIncidentDefaultsSetting();
  // RBAC: the OS update settings, their incident defaults included, need Manage on Software and every customer.
  const requires = useEveryCustomerRequirement('SOFTWARE_MANAGE');
  const settings = data.osUpdateSettings;
  return (
    <IncidentDefaultsCard
      value={readIncidentSettings(settings.incidentDefaults)}
      onChange={next => save(next, settings.addNewDevicesAutomatically)}
      disabled={saving}
      requires={requires}
    />
  );
}

interface IncidentDefaultsCardProps {
  /** Null while the defaults load: the switch locked, no incident yet. */
  value: IncidentSettings | null;
  onChange: (next: IncidentSettings) => void;
  disabled: boolean;
  requires?: ActionRequirement;
}

/** The section: the incident switch, then its severity and the ticket switch once an incident is made, then the ticket's
 * status and assignee. */
function IncidentDefaultsCard({ value, onChange, disabled, requires }: IncidentDefaultsCardProps) {
  const update = (patch: Partial<IncidentSettings>) => value && onChange({ ...value, ...patch });
  const severity = value?.severity ?? DEFAULT_INCIDENT_SEVERITY;
  return (
    <OsPolicySection title={TITLE} hint={HINT}>
      <div className="flex flex-col gap-[var(--spacing-system-m)] rounded-md border border-ods-border p-[var(--spacing-system-m)]">
        <SwitchCard
          checked={value?.createIncident ?? false}
          onCheckedChange={createIncident =>
            update({ createIncident, severity, createTicket: createIncident && Boolean(value?.createTicket) })
          }
          disabled={disabled}
          requires={requires}
          loading={!value}
          label={INCIDENT_COPY.createIncident.label}
          description={INCIDENT_COPY.createIncident.description}
        />
        {value?.createIncident && (
          <>
            <div className="content-md:w-1/3">
              <RequirementTooltip requires={requires} className="w-full">
                <Select
                  value={severity}
                  onValueChange={next => update({ severity: knownSeverity(next) ?? DEFAULT_INCIDENT_SEVERITY })}
                  disabled={disabled || isUnmet(requires)}
                >
                  <SelectTrigger label={INCIDENT_COPY.severity} labelVariant="large">
                    <SelectValue>{SEVERITY_OPTIONS.find(option => option.value === severity)?.label}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {SEVERITY_OPTIONS.map(option => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </RequirementTooltip>
            </div>
            <hr className="border-ods-border" />
            <SwitchCard
              checked={value.createTicket}
              onCheckedChange={createTicket => update({ createTicket })}
              disabled={disabled}
              requires={requires}
              label={INCIDENT_COPY.createTicket.label}
              description={INCIDENT_COPY.createTicket.description}
            />
            {value.createTicket && (
              <RequirementTooltip requires={requires} className="block">
                <ProfileTicketFields rule={value} onChange={onChange} disabled={disabled || isUnmet(requires)} />
              </RequirementTooltip>
            )}
          </>
        )}
      </div>
    </OsPolicySection>
  );
}
