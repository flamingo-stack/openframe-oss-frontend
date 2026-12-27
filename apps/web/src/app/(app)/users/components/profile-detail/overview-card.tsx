import type { ReactNode } from 'react';

/** A cell of an Overview card; `wide` takes the row whole. */
export interface OverviewCell {
  key: string;
  node: ReactNode;
  wide?: boolean;
}

/** Leaves out the cells a record has no value for, and types the rest. */
export function presentCells(cells: readonly (OverviewCell | false | '' | null | undefined)[]): OverviewCell[] {
  return cells.filter((cell): cell is OverviewCell => !!cell);
}

/** Two cells a row, in order; a wide one has its own, and a row it cuts short ends there. */
function toRows(cells: readonly OverviewCell[]): OverviewCell[][] {
  const rows: OverviewCell[][] = [];
  for (const cell of cells) {
    const last = rows.at(-1);
    if (last?.length === 1 && !last[0].wide && !cell.wide) last.push(cell);
    else rows.push([cell]);
  }
  return rows;
}

/** An Overview card (Figma IAM, 3.1): its title over a frame of 64px rows of two cells, with a line between two rows. */
export function OverviewCard({ title, cells }: { title: string; cells: readonly OverviewCell[] }) {
  return (
    <section className="flex min-w-0 flex-col gap-[var(--spacing-system-xsf)]">
      <h2 className="truncate text-ods-text-secondary text-h5">{title}</h2>
      <div className="overflow-hidden rounded-md border border-ods-border bg-ods-card">
        {toRows(cells).map(row => (
          <div
            key={row[0].key}
            className="grid grid-cols-2 gap-x-[var(--spacing-system-xsf)] border-b border-ods-border px-[var(--spacing-system-xsf)] last:border-b-0"
          >
            {row.map(cell => (
              <div
                key={cell.key}
                className={`flex min-h-16 min-w-0 items-center py-[var(--spacing-system-xsf)] ${cell.wide ? 'col-span-2' : ''}`}
              >
                {cell.node}
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
