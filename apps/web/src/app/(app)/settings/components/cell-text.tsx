'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { DataTable, TruncateText, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';

/**
 * A cell's text line; a bar of that line on a loading row (a loading scope, nothing read yet), where a formatter's empty
 * mark ("—") or a placeholder's id would otherwise be drawn as text.
 */
export function CellText({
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

/** A grid cell's text and, with it, what the card cell says on its second line. One bar on a loading row. */
export function GridCellText({ text, secondary }: { text: string; secondary?: string }) {
  if (useLoadingScope()) return <DataTable.Cell text="" />;
  return <DataTable.Cell text={text} secondary={secondary} />;
}
