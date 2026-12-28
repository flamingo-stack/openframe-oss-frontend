'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { namesUnder } from '../../utils/access-words';
import { GridCellText } from '../grid-cell-text';
import { HiddenAccess } from './hidden-access';
import type { PersonAccessCellProps } from './person-access-cell';

/** `PersonAccessCell` in the grid, which keeps the CUSTOMERS column at every width. */
export function PersonAccessGridCell({ access, column }: PersonAccessCellProps) {
  const loading = useLoadingScope();
  if (!access && !loading) return <HiddenAccess />;
  if (column === 'role') return <GridCellText text={access?.role ?? ''} />;
  return <GridCellText text={access?.customers ?? ''} secondary={access ? namesUnder(access) : undefined} />;
}
