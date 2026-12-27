'use client';

import { LockIcon, ShieldIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Tag, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { LoadingLine } from '@/app/components/shared/loading-line';
import type { RoleRecord } from '../utils/role-record';
import { holdersInWords } from '../utils/role-words';

interface RoleListProps {
  roles: readonly RoleRecord[];
  /** The role in the editor; marked where the editor is beside the list. */
  selectedId: string;
  /** The role with unsaved changes. */
  changedId: string | null;
  onSelect: (id: string) => void;
}

/** Every role of the tenant: which kind it is and who holds it. */
export function RoleList({ roles, selectedId, changedId, onSelect }: RoleListProps) {
  return (
    <nav aria-label="Roles" className="flex flex-col gap-[var(--spacing-system-m)]">
      <ul className="flex flex-col gap-[var(--spacing-system-xs)]">
        {roles.map(role => (
          <li key={role.id}>
            <RoleCard
              role={role}
              isSelected={role.id === selectedId}
              isChanged={role.id === changedId}
              onSelect={() => onSelect(role.id)}
            />
          </li>
        ))}
      </ul>
      <p className="text-ods-text-secondary text-h6">
        A custom role is deleted only when nobody holds it: no person, no invite, no key. To retire one in use, change
        its holders’ role first. Owner and Admin cannot be edited.
      </p>
    </nav>
  );
}

function RoleCard({
  role,
  isSelected,
  isChanged,
  onSelect,
}: {
  role: RoleRecord;
  isSelected: boolean;
  isChanged: boolean;
  onSelect: () => void;
}) {
  const loading = useLoadingScope();
  const Icon = role.locked ? LockIcon : ShieldIcon;
  return (
    <button
      type="button"
      aria-current={isSelected ? 'true' : undefined}
      onClick={onSelect}
      className={cn(
        'flex w-full items-center gap-[var(--spacing-system-sf)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-sf)] text-left transition-colors',
        'hover:bg-ods-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ods-accent',
        isSelected && !loading && 'content-md:border-ods-accent',
      )}
    >
      <span className="shrink-0 text-ods-text-secondary" aria-hidden>
        <Icon size={20} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        {loading ? (
          <>
            <LoadingLine as="span" type="h4" className="w-24" />
            <LoadingLine as="span" type="h6" className="w-40" />
          </>
        ) : (
          <>
            <span className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
              <span className="min-w-0 truncate text-ods-text-primary text-h4">{role.name}</span>
              {isChanged && <Tag as="span" size="compact" variant="warning" label="Unsaved" className="shrink-0" />}
            </span>
            <span className="text-ods-text-secondary text-h6">
              {[role.builtIn ? 'Built in' : 'Custom', ...holdersInWords(role.holders)].join(' · ')}
            </span>
          </>
        )}
      </span>
    </button>
  );
}
