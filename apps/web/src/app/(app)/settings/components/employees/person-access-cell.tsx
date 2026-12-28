'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { namesUnder } from '../../utils/access-words';
import { CellText } from '../cell-text';
import { HiddenAccess } from './hidden-access';
import type { PersonAccess } from './person-access';

export interface PersonAccessCellProps {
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
