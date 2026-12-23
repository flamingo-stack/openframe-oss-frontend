'use client';

import { ExpandSquareIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';
import { PREVIEW_THEME_CLASS } from './preview-theme';

interface PreviewThumbnailProps {
  label: string;
  onOpen: () => void;
  className?: string;
  children: ReactNode;
}

/**
 * A preview drawn small, opening the full-size one (`PreviewModal`).
 *
 * The click target is an overlay sibling, not a wrapper: the previews contain
 * real buttons (the step controls, the sidebar, the top bar's actions),
 * and a <button> around them is invalid HTML that React reports as a hydration
 * error. `inert` takes the whole thumbnail out of the pointer, focus and
 * accessibility trees at once, leaving exactly one interactive element.
 */
export function PreviewThumbnail({ label, onOpen, className, children }: PreviewThumbnailProps) {
  return (
    // Each card takes the preview theme on its own: on the wrapper,
    // `.ai-preview-theme` would re-point the background of the gap between them.
    <div className={cn('relative', PREVIEW_THEME_CLASS, className)}>
      <div inert className="h-full">
        {children}
      </div>
      {/* `group` belongs on the button, not the wrapper: `group-focus-visible`
          compiles to `.group:focus-visible`, and the wrapper can never take
          focus. The button is `inset-0`, so `group-hover` still covers the card. */}
      <button
        type="button"
        onClick={onOpen}
        aria-label={label}
        className="group absolute inset-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ods-accent"
      >
        <span className="absolute right-[var(--spacing-system-s)] top-[var(--spacing-system-s)] flex items-center gap-[var(--spacing-system-xs)] rounded-md bg-ods-overlay px-[var(--spacing-system-s)] py-[var(--spacing-system-xs)] text-ods-text-primary opacity-0 transition-opacity text-h6 group-hover:opacity-100 group-focus-visible:opacity-100">
          <ExpandSquareIcon className="size-4" />
          Expand
        </span>
      </button>
    </div>
  );
}
