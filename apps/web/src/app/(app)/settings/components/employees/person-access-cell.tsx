'use client';

import { InfoHint, TruncateText, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { needsPermissionReason } from '@/lib/access';
import { namesUnder } from '../../utils/access-words';
import { CellText, GridCellText } from '../cell-text';
import type { PersonAccess } from './person-access';

/** Access the signed-in person may not see, with the reason: never the empty mark, which reads as "none". */
export function HiddenAccess() {
  return (
    <span className="pointer-events-auto flex min-w-0 items-center gap-[var(--spacing-system-xxs)]">
      <TruncateText tone="secondary">Hidden</TruncateText>
      <InfoHint label="hidden access">{needsPermissionReason('USERS_AND_ROLES_VIEW')}</InfoHint>
    </span>
  );
}

interface PersonAccessCellProps {
  /** null: hidden from the signed-in person, or not read yet (a loading scope). */
  access: PersonAccess | null;
  column: 'role' | 'customers';
}

/** ROLE or CUSTOMERS of a card row. On a narrow list, which has no CUSTOMERS column, they stand under the role. */
export function PersonAccessCell({ access, column }: PersonAccessCellProps) {
  const loading = useLoadingScope();
  if (!access && !loading) return <HiddenAccess />;
  if (column === 'customers') {
    const names = access && namesUnder(access);
    return (
      <div className="flex min-w-0 flex-col">
        <CellText text={access?.customers ?? ''} />
        {names && <CellText variant="h6" tone="secondary" text={names} />}
      </div>
    );
  }
  return (
    <div className="flex min-w-0 flex-col">
      <CellText text={access?.role ?? ''} />
      <div className="min-w-0 content-md:hidden">
        <CellText variant="h6" tone="secondary" text={access?.customers ?? ''} />
      </div>
    </div>
  );
}

/** The same in the grid, which keeps the CUSTOMERS column at every width. */
export function PersonAccessGridCell({ access, column }: PersonAccessCellProps) {
  const loading = useLoadingScope();
  if (!access && !loading) return <HiddenAccess />;
  if (column === 'role') return <GridCellText text={access?.role ?? ''} />;
  return <GridCellText text={access?.customers ?? ''} secondary={access ? namesUnder(access) : undefined} />;
}
