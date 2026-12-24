import { RadioGroupBlock } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { MemoryKind } from '../api/memory-api';

const KIND_OPTIONS = [
  { value: 'RULE', label: 'Rule' },
  { value: 'NOTE', label: 'Note' },
];

const KIND_HINT: Record<MemoryKind, string> = {
  RULE: 'Mingo follows this rule in chats where it applies.',
  NOTE: 'Mingo can find this note in Memory for 90 days after saving.',
};

interface MemoryFactKindFieldProps {
  kind: MemoryKind;
  originalKind: MemoryKind;
  disabled: boolean;
  onChange: (kind: MemoryKind) => void;
}

export function MemoryFactKindField({ kind, originalKind, disabled, onChange }: MemoryFactKindFieldProps) {
  const convertsToNote = kind === 'NOTE' && originalKind === 'RULE';
  const hint = convertsToNote
    ? 'Mingo stops applying this as a rule. The note stays searchable for 90 days.'
    : KIND_HINT[kind];

  return (
    <div className="flex flex-col gap-[var(--spacing-system-xs)] rounded-md border border-ods-warning-tint-border bg-ods-warning-tint p-[var(--spacing-system-s)]">
      <p className="text-ods-text-primary text-h3">Kind</p>
      <RadioGroupBlock
        name="memory-fact-kind"
        value={kind}
        onValueChange={value => onChange(value === 'NOTE' ? 'NOTE' : 'RULE')}
        options={KIND_OPTIONS}
        variant="grouped"
        orientation="horizontal"
        disabled={disabled}
        aria-label="Kind"
      />
      <p className="text-ods-warning-tint-text text-h6">{hint}</p>
    </div>
  );
}
