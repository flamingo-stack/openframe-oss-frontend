'use client';

import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDate, formatTime } from '@/lib/format-date';
import type { ApiKeyRecord } from '../hooks/use-api-keys';
import { namesUnder } from '../utils/access-words';
import type { KeyAccessView } from '../utils/api-key-access';
import { CellText } from './cell-text';
import { GridCellText } from './grid-cell-text';

/** A date and its time on the grid's one line; a missing date is the empty mark alone. */
export function KeyGridDate({ value }: { value: ApiKeyRecord['createdAt'] | ApiKeyRecord['expiresAt'] }) {
  return <GridCellText text={formatDate(value)} secondary={value ? formatTime(value) : undefined} />;
}

/** A key's role, or its customers, with whose it is or what it stands for after it. */
function accessText(access: KeyAccessView, column: 'role' | 'customers'): { text: string; secondary?: string } {
  if (column === 'role') return { text: access.role, secondary: access.followsOwner ? 'Follows yours' : undefined };
  return { text: access.customers, secondary: namesUnder(access) };
}

interface KeyAccessCellProps {
  /** None on a loading row. */
  access: KeyAccessView | undefined;
  column: 'role' | 'customers';
}

/** A card's cell of the key's role or customers; a bar while a name it needs is still read. */
export function KeyAccessCell({ access, column }: KeyAccessCellProps) {
  const { text, secondary } = access ? accessText(access, column) : { text: EMPTY_VALUE };
  return (
    <LoadingWhen loading={access?.isNaming === true}>
      <div className="flex min-w-0 flex-col">
        <CellText text={text} />
        {secondary && <CellText variant="h6" tone="secondary" text={secondary} />}
      </div>
    </LoadingWhen>
  );
}

/** The same in the grid. */
export function KeyAccessGridCell({ access, column }: KeyAccessCellProps) {
  return (
    <LoadingWhen loading={access?.isNaming === true}>
      <GridCellText {...(access ? accessText(access, column) : { text: EMPTY_VALUE })} />
    </LoadingWhen>
  );
}
