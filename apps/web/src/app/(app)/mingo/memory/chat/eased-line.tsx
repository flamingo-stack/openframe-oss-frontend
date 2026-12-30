import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';

/**
 * A line over the composer that opens and closes over a moment, so the thread above moves smoothly. It stays mounted
 * while closed: the opening starts from it. The clip leaves room for a focus ring.
 */
export function EasedLine({ open, children }: { open: boolean; children?: ReactNode }) {
  return (
    <div
      className={cn(
        'grid transition-[grid-template-rows] duration-200 motion-reduce:transition-none',
        open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
      )}
    >
      <div className="min-h-0 min-w-0 overflow-clip [overflow-clip-margin:4px]">{open && children}</div>
    </div>
  );
}
