'use client';

import { MingoQuickActionWall } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { useDockComposerInset } from './use-dock-composer-inset';
import { OPENFRAME_QUICK_ACTION_ACCENT, useMingoQuickActionChips } from './use-mingo-quick-action-chips';

/** The row's side inset, the composer's (`ChatComposer` `inset`): `always`, or `wide` (none below `content-md`). */
const ROW_INSET_CLASS = {
  always: 'px-[var(--spacing-system-m)]',
  wide: 'px-0 content-md:px-[var(--spacing-system-m)]',
} as const;

interface MingoDockQuickActionsProps {
  /** Sends an action's instructions in a new chat (the dock's own send, which then opens it). */
  onSend: (instructions: string) => void;
}

/**
 * The quick-action row's place while the chat is not up (`DockComposerLoading`), on the routes where the chat then
 * draws the page's quick actions over its composer (`showsDockQuickActions`, `EmbeddableChat` `composerQuickActions`):
 * the chat's own quick-action row (`MingoQuickActionWall`, what the chat's empty state draws:
 * one line of tags that scrolls sideways, "All" at its right), with no caption over it ("What to ask Mingo?" is the home's button and in the chat history's ⋯).
 * A click sends the action's instructions at once (`onSend`).
 */
export function MingoDockQuickActions({ onSend }: MingoDockQuickActionsProps) {
  // The composer's own inset, from the one rule the dock reads too.
  const inset = useDockComposerInset();
  // In a loading scope (the dock's own loading form) the set is its loading form too.
  const inScope = useLoadingScope();
  const { chips, loading: chipsLoading } = useMingoQuickActionChips(onSend);

  const loading = chipsLoading || inScope;
  // No early exit on an empty set (a failed read, a 429, an empty list): the row keeps its line, unseen (`reserve`),
  // as the chat's own row over the composer does once it lands. Dropped here, the dock went 183 → 147 → 183 px
  // between its loading form and the chat (CU-17tkuw6fzqn).
  return (
    // Inset exactly like the composer card under it, so the two line up at every width
    // (`useDockComposerInset`): in the v2 chat column from md it is `wide`, none under 720px of
    // content (the column pads it) and `spacing-system-m` from there; under a page, on a phone and
    // outside v2, always `spacing-system-m`. The
    // row's distance to it as the design's dock draws it (`spacing-system-xs`). The row names
    // itself ("Quick actions").
    // `data-mingo-dock-quick-actions`: the reload seed's stylesheet finds the row (`globals.css`, CU-17tkuw6dfxm).
    <div data-mingo-dock-quick-actions="" className={cn('mb-[var(--spacing-system-xs)]', ROW_INSET_CLASS[inset])}>
      <MingoQuickActionWall
        quickActions={chips}
        // The row's "All" glyph in the grey of its chips' icons.
        accent={OPENFRAME_QUICK_ACTION_ACCENT}
        // While the actions are read the row holds its place, so the dock keeps its height and
        // the home's greeting, centred above it, does not move when they land.
        loading={loading}
        // With no action to show, the line's height stays, out of sight and out of reach (CU-17tkuw6fzqn).
        reserve
      />
    </div>
  );
}
