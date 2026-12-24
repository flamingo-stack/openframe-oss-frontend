'use client';

import { RadioGroupBlock, type RadioGroupBlockOption } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useMdUp } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useId } from 'react';

/** The modal's small lines: a choice's label, and the notes under the choices. */
export const NOTE_CLASSES = 'text-ods-text-secondary text-h6';

/** The options with labels that wrap: the block cuts a long one, and what tells the two profiles apart is at its end. */
export const wrapLabels = (options: RadioGroupBlockOption[]): RadioGroupBlockOption[] =>
  options.map(option => ({
    ...option,
    label: option.label === null ? null : <span className="block whitespace-normal break-words">{option.label}</span>,
  }));

/** One choice of the modal: its label over the options, side by side from `md`, where a name still fits. */
export function Choice({
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  label: string;
  options: RadioGroupBlockOption[];
  value: string | undefined;
  onChange?: (value: string) => void;
  disabled?: boolean;
}) {
  const labelId = useId();
  const groupName = useId();
  // Unknown until the media query answers: only a phone stacks, so a desktop does not reflow.
  const stacked = useMdUp() === false;
  return (
    <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
      <span id={labelId} className={NOTE_CLASSES}>
        {label}
      </span>
      <RadioGroupBlock
        name={groupName}
        aria-labelledby={labelId}
        orientation={stacked ? 'vertical' : 'horizontal'}
        options={wrapLabels(options)}
        value={value}
        onValueChange={onChange}
        disabled={disabled}
      />
    </div>
  );
}
