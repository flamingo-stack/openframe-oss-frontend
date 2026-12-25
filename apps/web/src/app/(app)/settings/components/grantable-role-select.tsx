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

/** The option for no role: Radix forbids an empty value. No role has this id. */
const NO_ROLE = '__none__';

/** The option that names no role, first in the list. */
export interface NoRoleOption {
  label: string;
  /** It cannot be picked: a role has to be. */
  disabled?: boolean;
}

interface GrantableRoleSelectProps {
  /** null: `noRole`, or nothing picked yet where it cannot be. */
  value: GrantableRole | null;
  onChange: (role: GrantableRole | null) => void;
  roles: readonly GrantableRole[];
  /** Left out where a role always has to be named. */
  noRole?: NoRoleOption;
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
  noRole,
  help,
  error,
  disabled,
}: GrantableRoleSelectProps) {
  const id = useId();
  const textId = `${id}-text`;
  // A picked role that is not offered (any more) stays named: a Select whose value matches no item draws an empty box.
  const withdrawn = value && !roles.some(role => role.id === value.id) ? value : null;
  const text = error ?? help;
  const isLoading = useLoadingScope();

  return (
    <div className="flex flex-col gap-[var(--spacing-system-xs)]">
      <Select
        value={value?.id ?? (noRole && !noRole.disabled ? NO_ROLE : '')}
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
          <SelectValue placeholder="Select Role" />
        </SelectTrigger>
        <SelectContent>
          {noRole && (
            <SelectItem value={NO_ROLE} disabled={noRole.disabled}>
              {noRole.label}
            </SelectItem>
          )}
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
