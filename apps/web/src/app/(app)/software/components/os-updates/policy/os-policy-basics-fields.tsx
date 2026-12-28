'use no memo';
'use client';

import { CheckboxBlock, Input } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type Control, Controller, useWatch } from 'react-hook-form';
import { durationLabel } from '../shared/os-update-presentation';
import { type OsPolicyFormValues, RESTART_COUNTDOWNS, RESTART_DEADLINES } from './os-policy-schema';
import { OsPolicySection } from './os-policy-section';
import { OsPolicySelect } from './os-policy-select';

const NO_DEADLINE_HINT = `Updates install, then wait for a restart: the device restarts only when its user restarts it, or when you press "Restart Now" on the device page.`;
const DEADLINE_HINT =
  "Nobody signed in, or the screen is locked: the device restarts right after the install. Someone is working: they're asked and can postpone until the deadline, then the countdown runs.";

interface OsPolicyBasicsFieldsProps {
  control: Control<OsPolicyFormValues>;
  disabled: boolean;
}

/** The top of the policy form (design P2): its name, whether it installs on its own, and how devices restart. */
export function OsPolicyBasicsFields({ control, disabled }: OsPolicyBasicsFieldsProps) {
  const restartDeadline = useWatch({ control, name: 'restartDeadline' });
  return (
    <OsPolicySection title={null} hint={restartDeadline === 'none' ? NO_DEADLINE_HINT : DEADLINE_HINT}>
      <Controller
        name="name"
        control={control}
        render={({ field, fieldState }) => (
          <Input
            {...field}
            label="Policy Name"
            labelVariant="large"
            placeholder="Workstations"
            error={fieldState.error?.message}
            disabled={disabled}
          />
        )}
      />
      <Controller
        name="enabled"
        control={control}
        render={({ field }) => (
          <CheckboxBlock
            checked={field.value}
            onCheckedChange={field.onChange}
            disabled={disabled}
            label="Enable Auto-Update"
            description={`Installs new Windows updates automatically on the selected devices. When off, they update only when you run "Update All" or "Install Now".`}
          />
        )}
      />
      <div className="grid grid-cols-1 gap-[var(--spacing-system-m)] content-md:grid-cols-2">
        <OsPolicySelect
          control={control}
          name="restartDeadline"
          label="Restart deadline if the device is in use"
          options={RESTART_DEADLINES}
          storedLabel={seconds => `${durationLabel(Number(seconds))} after the first ask`}
          disabled={disabled}
        />
        {restartDeadline !== 'none' && (
          <OsPolicySelect
            control={control}
            name="countdown"
            label="Countdown before restarting"
            options={RESTART_COUNTDOWNS}
            storedLabel={seconds => durationLabel(Number(seconds))}
            disabled={disabled}
          />
        )}
      </div>
    </OsPolicySection>
  );
}
