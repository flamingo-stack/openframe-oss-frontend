'use client';

import {
  BuildingIcon,
  IdCardIcon,
  LightbulbIcon,
  UserLockIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  ActionsMenuDropdown,
  type ActionsMenuGroup,
  type ActionsMenuItem,
  Tag,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { InfoCell } from '@/app/components/shared/info-cell';
import { ValueText } from '@/app/components/shared/value-text';
import type { MemoryEntry, MemoryScopeKind } from '../api/memory-api';
import { lastUsedLine, scopeReach, scopeSubject, sourceLine } from '../utils/memory-presentation';

const SCOPE_ICON: Record<MemoryScopeKind, typeof BuildingIcon> = {
  TENANT: BuildingIcon,
  CUSTOMER: IdCardIcon,
  PERSONAL: UserLockIcon,
  SESSION: UserLockIcon,
};

/** The fact's wording, two lines; the whole text on hover and in the Edit dialog. */
export function FactCell({ entry, forgotten }: { entry: MemoryEntry; forgotten?: boolean }) {
  const loading = useLoadingScope();
  if (loading) {
    return <ValueText value={null} loading skeletonWidth="w-64" />;
  }
  return (
    <div className="flex min-w-0 flex-col gap-[var(--spacing-system-xxs)]">
      <p
        title={entry.text}
        className={`line-clamp-2 break-words text-h4 ${forgotten ? 'text-ods-text-secondary line-through' : 'text-ods-text-primary'}`}
      >
        {entry.text}
      </p>
      {entry.kind === 'NOTE' && entry.candidate && !forgotten ? (
        <Tag
          variant="grey"
          size="stamp"
          className="self-start"
          icon={<LightbulbIcon className="size-3" />}
          label="Reads like a rule"
        />
      ) : null}
    </div>
  );
}

/** Only on the Forgotten tab: whether it was a rule or a note. */
export function KindCell({ entry }: { entry: MemoryEntry }) {
  const loading = useLoadingScope();
  return (
    <Tag
      variant="grey"
      size="compact"
      loading={loading}
      label={loading ? '' : entry.kind === 'RULE' ? 'Rule' : 'Note'}
    />
  );
}

/** Who recalls the fact: the layer's icon, its subject ("Northwind Logistics", "Workspace"), and its reach in words. */
export function LayerCell({
  entry,
  customerNames,
}: {
  entry: MemoryEntry;
  customerNames: ReadonlyMap<string, string>;
}) {
  const loading = useLoadingScope();
  const Icon = SCOPE_ICON[loading ? 'TENANT' : entry.scope.kind];
  return (
    <InfoCell
      value={loading ? null : scopeSubject(entry.scope, customerNames)}
      label={loading ? '' : scopeReach(entry.scope)}
      icon={<Icon className="size-5 text-ods-text-secondary" />}
      iconSkeleton={{ size: 'sm' }}
      labelSkeletonWidth="w-36"
    />
  );
}

/** Who wrote the fact and how. */
export function SourceCell({ entry }: { entry: MemoryEntry }) {
  const loading = useLoadingScope();
  const line = loading ? null : sourceLine(entry);
  return <InfoCell value={line?.who ?? null} label={line?.how ?? ''} labelSkeletonWidth="w-28" />;
}

/** What the fact did last, and how long a note is kept. */
export function LastUsedCell({ entry }: { entry: MemoryEntry }) {
  const loading = useLoadingScope();
  const line = loading ? null : lastUsedLine(entry);
  return <InfoCell value={line?.primary ?? null} label={line?.secondary ?? ''} />;
}

export type MemoryRowAction = 'edit' | 'promote' | 'openSource' | 'forget' | 'delete' | 'restore' | 'history';

/** The row's ⋯: every operation the server allows on it (`allowedActions`), in the brief's order. */
export function MemoryActionsCell({
  entry,
  canOpenSource,
  onAction,
}: {
  entry: MemoryEntry;
  canOpenSource: boolean;
  onAction: (action: MemoryRowAction) => void;
}) {
  const loading = useLoadingScope();
  const allowed = new Set(loading ? [] : entry.allowedActions);
  const items: ActionsMenuItem[] = [];
  if (!loading && entry.status === 'FORGOTTEN') {
    items.push({ id: 'history', label: 'View history', onClick: () => onAction('history') });
  }
  if (allowed.has('RESTORE')) items.push({ id: 'restore', label: 'Restore', onClick: () => onAction('restore') });
  if (allowed.has('EDIT')) items.push({ id: 'edit', label: 'Edit', onClick: () => onAction('edit') });
  if (allowed.has('PROMOTE') && entry.kind === 'NOTE') {
    items.push({ id: 'promote', label: 'Make it a rule', onClick: () => onAction('promote') });
  }
  if (!loading && canOpenSource) {
    items.push({ id: 'openSource', label: 'Open source chat', onClick: () => onAction('openSource') });
  }
  if (allowed.has('FORGET')) items.push({ id: 'forget', label: 'Forget', onClick: () => onAction('forget') });
  if (allowed.has('DELETE')) {
    items.push({ id: 'delete', label: 'Delete', onClick: () => onAction('delete'), danger: true });
  }
  const groups: ActionsMenuGroup[] = items.length ? [{ items }] : [];
  return (
    <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
      <ActionsMenuDropdown groups={groups} triggerAriaLabel="Fact actions" />
    </div>
  );
}
