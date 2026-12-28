'use client';

import { PenEditIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionRequirement,
  Button,
  LoadingWhen,
  Switch,
  TextHold,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { useEveryCustomerRequirement } from '@/app/hooks/use-every-customer-requirement';
import { usePermissionOrAdminGate, usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { routes } from '@/lib/routes';
import type { IncidentSettingsValues } from './incident-settings-fields';
import { type IncidentSettingsSectionId, sectionName, sectionsLine, sectionTitle } from './incident-settings-labels';
import { ResponseTimesRows, SettingsSection, TicketsControls } from './incident-settings-sections';
import { useIncidentSettingsActions } from './use-incident-settings-actions';

const DESCRIPTIONS: Record<IncidentSettingsSectionId, string> = {
  responseTimes:
    'How long an acknowledgement lasts for each severity. When it runs out, the incident goes back to New.',
  tickets: 'Whether a new incident files a ticket by itself, linked to the incident and resolved with it.',
};

interface IncidentSettingsFormProps {
  /** Absent while the settings are read. */
  settings?: IncidentSettingsValues;
  /** A customer's raw `organizationId`, or null for the tenant defaults. */
  organizationId: string | null;
  /** The customer's name for its line and toasts; absent on the tenant. */
  customerName?: string;
}

/** One section its own and one inherited: the longest form of the customer's sections line. */
const MIXED_SECTIONS: Record<IncidentSettingsSectionId, boolean> = { responseTimes: true, tickets: false };

/**
 * One scope's Incident Settings: the tenant defaults, or a customer's, where each section takes the tenant defaults
 * or its own values (the Use tenant defaults switch). Every change saves at once. With roles on, Manage on Incidents
 * changes them and the rest see them disabled with the reason; with roles off, admins and owners, as before. The tenant
 * defaults also need every customer.
 */
export function IncidentSettingsForm({ settings, organizationId, customerName }: IncidentSettingsFormProps) {
  const canEdit = usePermissionOrAdminGate('INCIDENTS_MANAGE') === 'allowed';
  const manage = usePermissionRequirement('INCIDENTS_MANAGE');
  const manageDefaults = useEveryCustomerRequirement('INCIDENTS_MANAGE');
  const actions = useIncidentSettingsActions(organizationId, customerName);
  const [confirming, setConfirming] = useState<IncidentSettingsSectionId | null>(null);
  const customer = organizationId !== null;
  const requires = customer ? manage : manageDefaults;
  const locked = !settings || !canEdit || actions.isSaving;
  const own: Record<IncidentSettingsSectionId, boolean> = {
    responseTimes: settings?.responseTimes.own ?? false,
    tickets: settings?.tickets.own ?? false,
  };

  const customerLine = sectionsLine(customerName ?? 'This customer', own);
  // Which sections are its own is the answer being waited for, so the bars hold the longest sentence it can make.
  const heldCustomerLine = sectionsLine(customerName ?? 'This customer', MIXED_SECTIONS);

  // Its own values start from what it inherits now.
  const makeOwn = (section: IncidentSettingsSectionId) => {
    if (!settings) return;
    const title = `Own ${sectionName(section)}, starting from the tenant defaults`;
    if (section === 'responseTimes') actions.saveResponseTimes(settings.responseTimes.lasts, title);
    else actions.saveTickets(settings.tickets.minSeverity, title);
  };

  const aside = (section: IncidentSettingsSectionId) =>
    customer ? (
      <UseDefaultsSwitch
        section={section}
        inherits={!own[section]}
        disabled={locked}
        requires={requires}
        onChange={inherit => (inherit ? setConfirming(section) : makeOwn(section))}
      />
    ) : undefined;

  return (
    <LoadingWhen loading={!settings}>
      <div className="flex flex-col gap-[var(--spacing-system-l)]">
        {customer && (
          <p className="text-ods-text-secondary text-h6">
            {/* The line is always there for a customer: while it is read, bars over its longest form. */}
            {settings ? customerLine : <TextHold>{heldCustomerLine}</TextHold>}
          </p>
        )}
        <SettingsSection
          title={sectionTitle('responseTimes')}
          description={DESCRIPTIONS.responseTimes}
          aside={aside('responseTimes')}
        >
          <ResponseTimesRows
            settings={settings}
            readOnly={locked || (customer && !own.responseTimes)}
            requires={requires}
            actions={actions}
          />
        </SettingsSection>
        <SettingsSection title={sectionTitle('tickets')} description={DESCRIPTIONS.tickets} aside={aside('tickets')}>
          <TicketsControls
            settings={settings}
            readOnly={locked || (customer && !own.tickets)}
            requires={requires}
            actions={actions}
          />
        </SettingsSection>
      </div>
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={open => {
          if (!open) setConfirming(null);
        }}
        title="Use Tenant Defaults"
        description={
          confirming
            ? `${customerName ?? 'This customer'}'s own ${sectionName(confirming)} are replaced by the tenant defaults. Later changes to the defaults apply here too.`
            : ''
        }
        confirmLabel="Use Defaults"
        isPending={actions.isSaving}
        onConfirm={() => {
          if (confirming) actions.restoreDefaults(confirming, { onSettled: () => setConfirming(null) });
        }}
      />
    </LoadingWhen>
  );
}

interface UseDefaultsSwitchProps {
  section: IncidentSettingsSectionId;
  inherits: boolean;
  disabled: boolean;
  requires: ActionRequirement;
  onChange: (inherit: boolean) => void;
}

/** A customer's section takes the tenant defaults (on) or its own values (off); Edit Defaults opens the tenant's. */
function UseDefaultsSwitch({ section, inherits, disabled, requires, onChange }: UseDefaultsSwitchProps) {
  const router = useRouter();
  const switchId = useId();
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-[var(--spacing-system-m)]">
      {inherits && (
        <Button
          variant="outline"
          size="small"
          leftIcon={<PenEditIcon className="size-5 text-ods-text-secondary" />}
          onClick={() => router.push(routes.incidents.settings)}
        >
          Edit Defaults
        </Button>
      )}
      <div className="flex items-center gap-[var(--spacing-system-xs)]">
        <RequirementTooltip requires={requires}>
          <Switch
            id={switchId}
            checked={inherits}
            disabled={disabled || isUnmet(requires)}
            onCheckedChange={onChange}
            aria-label={`Use tenant defaults for ${sectionName(section)}`}
          />
        </RequirementTooltip>
        <label htmlFor={switchId} className="text-ods-text-primary text-h6">
          Use tenant defaults
        </label>
      </div>
    </div>
  );
}
