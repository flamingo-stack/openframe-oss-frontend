'use client';

import { DataTable, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';

/** A grid cell's text and, with it, what the card cell says on its second line. One bar on a loading row. */
export function GridCellText({ text, secondary }: { text: string; secondary?: string }) {
  if (useLoadingScope()) return <DataTable.Cell text="" />;
  return <DataTable.Cell text={text} secondary={secondary} />;
}
