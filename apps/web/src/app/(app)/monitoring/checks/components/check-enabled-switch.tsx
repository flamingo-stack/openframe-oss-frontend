'use client';

import { type ActionRequirement, Switch } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';

interface CheckEnabledSwitchProps {
  /** Undefined while the check is read: the switch is drawn off and inert. */
  enabled: boolean | undefined;
  disabled: boolean;
  /** Manage on Monitoring (RBAC): unmet, the switch is drawn disabled with the reason. */
  requires?: ActionRequirement;
  onToggle: (enabled: boolean) => void;
}

/** The check's switch for every device, in the page title's selector slot. */
export function CheckEnabledSwitch({ enabled, disabled, requires, onToggle }: CheckEnabledSwitchProps) {
  return (
    <div className="flex items-center gap-[var(--spacing-system-xs)]">
      <RequirementTooltip requires={requires}>
        <Switch
          checked={enabled ?? false}
          disabled={disabled || isUnmet(requires)}
          onCheckedChange={onToggle}
          aria-label="Enabled for all devices"
        />
      </RequirementTooltip>
      <span className="text-ods-text-primary text-h6">{enabled === false ? 'Off' : 'Enabled'}</span>
    </div>
  );
}
