'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useId } from 'react';
import type { GrantableRole } from '../hooks/use-grantable-access';

/** The option for no role of its own: Radix forbids an empty value. No role has this id. */
const NO_ROLE = '__none__';

interface GrantableRoleSelectProps {
  /** null: the first option, `noRoleLabel`. */
  value: GrantableRole | null;
  onChange: (role: GrantableRole | null) => void;
  roles: readonly GrantableRole[];
  /** The option that gives no role, first in the list. */
  noRoleLabel: string;
  /** What the picked option means. */
  help?: string;
  error?: string;
  disabled?: boolean;
}

/** The role to give, out of those the signed-in person may give (`useGrantableAccess`). */
export function GrantableRoleSelect({
  value,
  onChange,
  roles,
  noRoleLabel,
  help,
  error,
  disabled,
}: GrantableRoleSelectProps) {
  const id = useId();
  const textId = `${id}-text`;
  // A picked role that is no longer offered stays named: a Select whose value matches no item draws an empty box.
  const withdrawn = value && !roles.some(role => role.id === value.id) ? value : null;
  const text = error ?? help;
  const isLoading = useLoadingScope();

  return (
    <div className="flex flex-col gap-[var(--spacing-system-xs)]">
      <Select
        value={value?.id ?? NO_ROLE}
        onValueChange={roleId => onChange(roles.find(role => role.id === roleId) ?? null)}
        disabled={disabled}
      >
        <SelectTrigger
          label="Role"
          labelVariant="large"
          aria-label="Role"
          aria-describedby={text ? textId : undefined}
          invalid={Boolean(error)}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_ROLE}>{noRoleLabel}</SelectItem>
          {roles.map(role => (
            <SelectItem key={role.id} value={role.id}>
              {role.name}
            </SelectItem>
          ))}
          {withdrawn && (
            <SelectItem value={withdrawn.id} disabled>
              {withdrawn.name}
            </SelectItem>
          )}
        </SelectContent>
      </Select>
      {text && (
        <p
          id={textId}
          role={error ? 'alert' : undefined}
          className={error ? 'text-ods-error text-h6' : 'text-ods-text-secondary text-h6'}
        >
          {isLoading ? <TextLineSkeleton as="span" type="h6" className="w-3/4" /> : text}
        </p>
      )}
    </div>
  );
}
