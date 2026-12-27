'use client';

import { Copy01Icon, LockIcon, TrashIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Button,
  Input,
  Label,
  Tag,
  Textarea,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useId } from 'react';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { LoadingLine } from '@/app/components/shared/loading-line';
import type { EditedRole } from '../utils/role-draft';
import type { RoleRecord } from '../utils/role-record';
import { whoHasTheRole } from '../utils/role-words';

/** An action on the role: why it cannot be used now, if it cannot. */
export interface RoleAction {
  problem: string | undefined;
  onClick: () => void;
}

interface RoleHeaderProps {
  role: RoleRecord;
  edited: EditedRole;
  /** Why the whole role is read-only; undefined when it can be edited. */
  readOnlyReason: string | undefined;
  /** What is wrong with the edited fields. */
  problems: { name?: string; description?: string };
  disabled: boolean;
  onField: (field: 'name' | 'description', value: string) => void;
  /** Null: not offered for this role. */
  duplicate: RoleAction | null;
  remove: RoleAction | null;
}

/** The role in the editor: its name and description (fields, for a custom one), who holds it, Duplicate and Delete. */
export function RoleHeader({
  role,
  edited,
  readOnlyReason,
  problems,
  disabled,
  onField,
  duplicate,
  remove,
}: RoleHeaderProps) {
  const id = useId();
  const loading = useLoadingScope();
  const hasFields = !role.builtIn && !readOnlyReason;
  return (
    <div className="flex flex-col gap-[var(--spacing-system-m)]">
      <div className="flex flex-col gap-[var(--spacing-system-m)] content-md:flex-row content-md:items-start content-md:justify-between">
        <div className="flex min-w-0 flex-col gap-[var(--spacing-system-xxs)]">
          {loading ? (
            <>
              <LoadingLine type="h2" className="w-48" />
              <LoadingLine type="h6" className="w-72" />
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-[var(--spacing-system-xs)]">
                <h2 className="min-w-0 break-words text-ods-text-primary text-h2">{role.name}</h2>
                {role.builtIn && (
                  <Tag as="span" size="compact" variant="grey" label={role.locked ? 'Built in · locked' : 'Built in'} />
                )}
              </div>
              {!hasFields && role.description && (
                <p className="break-words text-ods-text-primary text-h4">{role.description}</p>
              )}
              <p className="text-ods-text-secondary text-h6">{whoHasTheRole(role.holders)}</p>
            </>
          )}
        </div>
        <div className="flex shrink-0 gap-[var(--spacing-system-xs)]">
          {duplicate && <ActionButton label="Duplicate" icon={<Copy01Icon />} action={duplicate} disabled={disabled} />}
          {remove && (
            <ActionButton
              label="Delete"
              icon={<TrashIcon className="text-ods-error" />}
              action={remove}
              disabled={disabled}
            />
          )}
        </div>
      </div>
      {readOnlyReason && !loading && (
        <p
          data-loading-optional
          className="flex items-center gap-[var(--spacing-system-xs)] text-ods-text-secondary text-h6"
        >
          <LockIcon size={16} className="shrink-0" aria-hidden />
          {readOnlyReason}
        </p>
      )}
      {hasFields && (
        <>
          <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
            <Label variant="large" htmlFor={`${id}-name`}>
              Name
            </Label>
            <Input
              id={`${id}-name`}
              value={edited.name}
              onChange={event => onField('name', event.target.value)}
              error={problems.name}
              disabled={disabled}
              className="bg-ods-card"
            />
          </div>
          <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
            <Label variant="large" htmlFor={`${id}-description`}>
              Description
            </Label>
            <Textarea
              id={`${id}-description`}
              value={edited.description}
              onChange={event => onField('description', event.target.value)}
              placeholder="Who holds it and what they do"
              error={problems.description}
              disabled={disabled}
              rows={2}
              className="bg-ods-card"
            />
          </div>
        </>
      )}
    </div>
  );
}

function ActionButton({
  label,
  icon,
  action,
  disabled,
}: {
  label: string;
  icon: React.ReactNode;
  action: RoleAction;
  disabled: boolean;
}) {
  const requires = { met: action.problem === undefined, reason: action.problem ?? '' };
  return (
    <RequirementTooltip requires={requires}>
      <Button variant="outline" leftIcon={icon} onClick={action.onClick} disabled={disabled || isUnmet(requires)}>
        {label}
      </Button>
    </RequirementTooltip>
  );
}
