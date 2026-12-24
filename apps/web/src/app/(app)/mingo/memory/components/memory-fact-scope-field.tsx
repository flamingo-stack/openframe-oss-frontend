import { RadioGroupBlock } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { MemoryScopeKind } from '../api/memory-api';
import { type PickableScope, PICKABLE_SCOPES, SCOPE_AUDIENCE, scopeLabel } from '../utils/memory-presentation';

const SCOPE_OPTIONS = PICKABLE_SCOPES.map(scope => ({
  value: scope,
  label: scopeLabel(scope),
  description: SCOPE_AUDIENCE[scope],
}));

interface MemoryFactScopeFieldProps {
  scope: MemoryScopeKind;
  sessionOnly: boolean;
  disabled: boolean;
  onChange: (scope: PickableScope) => void;
}

export function MemoryFactScopeField({ scope, sessionOnly, disabled, onChange }: MemoryFactScopeFieldProps) {
  if (sessionOnly) return <p className="text-ods-text-secondary text-h6">This chat only</p>;

  return (
    <RadioGroupBlock
      name="memory-scope"
      value={scope}
      onValueChange={value => {
        const next = PICKABLE_SCOPES.find(option => option === value);
        if (next) onChange(next);
      }}
      options={SCOPE_OPTIONS}
      variant="grouped"
      disabled={disabled}
      aria-label="Who recalls it"
    />
  );
}
