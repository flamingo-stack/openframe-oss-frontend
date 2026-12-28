'use client';

import {
  BuildingIcon,
  ClockHistoryIcon,
  EraserIcon,
  ExternalLinkIcon,
  IdCardIcon,
  LightbulbIcon,
  PenEditIcon,
  Rotate360Icon,
  TrashIcon,
  UserLockIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';

const MENU_ICON = 'size-[var(--icon-size-icon-size)] text-ods-text-secondary';
import {
  type ActionRequirement,
  ActionsMenuDropdown,
  type ActionsMenuGroup,
  type ActionsMenuItem,
  DataTable,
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
      {/* What the hidden columns say, where the table is too narrow for them: the layer below md, the source and the
          last use below lg. */}
      <p className="text-ods-text-secondary text-h6 content-lg:hidden">
        <span className="content-md:hidden">{scopeSubject(entry.scope)} · </span>
        {sourceLine(entry).who} · {lastUsedLine(entry).primary}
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

/**
 * The fact in the grid: one line in the 48px row, the whole text on hover. The grid keeps every column (they scroll
 * sideways), so the card's caption repeating the hidden ones has no place here.
 */
export function FactGridCell({ entry, forgotten }: { entry: MemoryEntry; forgotten?: boolean }) {
  const loading = useLoadingScope();
  return (
    <DataTable.Cell
      text={loading ? '' : entry.text}
      tone={forgotten ? 'secondary' : 'primary'}
      tag={
        entry.kind === 'NOTE' && entry.candidate && !forgotten ? (
          <Tag variant="grey" size="stamp" icon={<LightbulbIcon className="size-3" />} label="Reads like a rule" />
        ) : undefined
      }
    />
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
export function LayerCell({ entry }: { entry: MemoryEntry }) {
  const loading = useLoadingScope();
  const Icon = SCOPE_ICON[loading ? 'TENANT' : entry.scope.kind];
  return (
    <InfoCell
      value={loading ? null : scopeSubject(entry.scope)}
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

/**
 * The row's ⋯: every operation the server allows on it (`allowedActions`), in the brief's order. `requires` is what the
 * writes need (Manage on Mingo, RBAC): unmet, Restore, Edit, Make It a Rule, Forget and Delete are drawn disabled with
 * the reason; View History and Open Original Chat stay.
 */
export function MemoryActionsCell({
  entry,
  canOpenSource,
  onAction,
  requires,
}: {
  entry: MemoryEntry;
  canOpenSource: boolean;
  onAction: (action: MemoryRowAction) => void;
  requires?: ActionRequirement;
}) {
  const loading = useLoadingScope();
  const allowed = new Set(loading ? [] : entry.allowedActions);
  const items: ActionsMenuItem[] = [];
  if (allowed.has('RESTORE')) {
    items.push({
      id: 'restore',
      label: 'Restore',
      icon: <Rotate360Icon className={MENU_ICON} />,
      onClick: () => onAction('restore'),
      requires,
    });
  }
  if (allowed.has('EDIT')) {
    items.push({
      id: 'edit',
      label: 'Edit',
      icon: <PenEditIcon className={MENU_ICON} />,
      onClick: () => onAction('edit'),
      requires,
    });
  }
  if (allowed.has('PROMOTE') && entry.kind === 'NOTE') {
    items.push({
      id: 'promote',
      label: 'Make It a Rule',
      icon: <LightbulbIcon className={MENU_ICON} />,
      onClick: () => onAction('promote'),
      requires,
    });
  }
  if (!loading) {
    items.push({
      id: 'history',
      label: 'View History',
      icon: <ClockHistoryIcon className={MENU_ICON} />,
      onClick: () => onAction('history'),
    });
  }
  if (!loading && canOpenSource) {
    items.push({
      id: 'openSource',
      label: 'Open Original Chat',
      icon: <ExternalLinkIcon className={MENU_ICON} />,
      onClick: () => onAction('openSource'),
    });
  }
  const destructive: ActionsMenuItem[] = [];
  if (allowed.has('FORGET')) {
    destructive.push({
      id: 'forget',
      label: 'Forget',
      icon: <EraserIcon className={MENU_ICON} />,
      onClick: () => onAction('forget'),
      requires,
    });
  }
  if (allowed.has('DELETE')) {
    destructive.push({
      id: 'delete',
      label: 'Delete',
      icon: <TrashIcon className="size-[var(--icon-size-icon-size)]" />,
      onClick: () => onAction('delete'),
      requires,
      danger: true,
    });
  }
  const groups: ActionsMenuGroup[] = [items, destructive]
    .filter(group => group.length > 0)
    .map(group => ({ items: group }));
  return (
    <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
      <ActionsMenuDropdown groups={groups} triggerAriaLabel="Fact actions" />
    </div>
  );
}
