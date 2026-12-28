'use client';

import { LockIcon, ShieldIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Tag, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { LoadingLine } from '@/app/components/shared/loading-line';
import type { RoleRecord } from '../utils/role-record';
import { holdersInWords } from '../utils/role-words';

interface RoleCardProps {
  role: RoleRecord;
  /** The role in the editor. */
  isSelected: boolean;
  /** It has unsaved changes. */
  isChanged: boolean;
  onSelect: () => void;
}

/** One role of the list: its name, its kind and who holds it. While the roles are read it is drawn with lines. */
export function RoleCard({ role, isSelected, isChanged, onSelect }: RoleCardProps) {
  const loading = useLoadingScope();
  const Icon = role.locked ? LockIcon : ShieldIcon;
  return (
    <button
      type="button"
      aria-current={isSelected ? 'true' : undefined}
      onClick={onSelect}
      className={cn(
        'flex w-full items-center gap-[var(--spacing-system-sf)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-sf)] text-left transition-colors',
        'hover:bg-ods-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ods-accent',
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
