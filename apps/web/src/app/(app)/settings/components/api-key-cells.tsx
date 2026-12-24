'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import {
  DataTable,
  LoadingWhen,
  TruncateText,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDate, formatTime } from '@/lib/format-date';
import type { ApiKeyRecord } from '../hooks/use-api-keys';
import type { KeyAccessView } from '../utils/api-key-access';

/**
 * A cell's text line; a bar of that line on a loading row (a loading scope, no key yet), where a formatter's empty
 * mark ("—") or a placeholder's id would otherwise be drawn as text.
 */
export function KeyText({
  text,
  variant,
  tone,
  mono,
}: {
  text: string;
  variant?: 'h6';
  tone?: 'secondary';
  mono?: boolean;
}) {
  if (useLoadingScope()) return <TextLineSkeleton type={variant ?? 'h4'} className="w-3/4" />;
  return (
    <TruncateText variant={variant} tone={tone} mono={mono}>
      {text}
    </TruncateText>
  );
}

/**
 * A grid cell's one line: the text and, after it, what the card cell says on its second line. One bar on a loading row.
 */
export function KeyGridText({ text, secondary }: { text: string; secondary?: string }) {
  if (useLoadingScope()) return <DataTable.Cell text="" />;
  return <DataTable.Cell text={text} secondary={secondary} />;
}

/** A date and its time on the grid's one line; a missing date is the empty mark alone. */
export function KeyGridDate({ value }: { value: ApiKeyRecord['createdAt'] | ApiKeyRecord['expiresAt'] }) {
  return <KeyGridText text={formatDate(value)} secondary={value ? formatTime(value) : undefined} />;
}

/** A key's role, or its customers, with whose it is or what it stands for after it. */
function accessText(access: KeyAccessView, column: 'role' | 'customers'): { text: string; secondary?: string } {
  if (column === 'role') return { text: access.role, secondary: access.followsOwner ? 'Follows yours' : undefined };
  const { customers, customerNames } = access;
  return { text: customers, secondary: customerNames.length > 1 ? customerNames.join(', ') : undefined };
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
        <KeyText text={text} />
        {secondary && <KeyText variant="h6" tone="secondary" text={secondary} />}
      </div>
    </LoadingWhen>
  );
}

/** The same in the grid. */
export function KeyAccessGridCell({ access, column }: KeyAccessCellProps) {
  return (
    <LoadingWhen loading={access?.isNaming === true}>
      <KeyGridText {...(access ? accessText(access, column) : { text: EMPTY_VALUE })} />
    </LoadingWhen>
  );
}
