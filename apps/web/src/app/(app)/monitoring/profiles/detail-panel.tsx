import type { ReactNode } from 'react';

/** A bordered card of value-over-label cells, row by row: the profile's details and a device's enrollment. */
export function DetailPanel({ children }: { children: ReactNode }) {
  return <div className="overflow-hidden rounded-[6px] border border-ods-border bg-ods-card">{children}</div>;
}
