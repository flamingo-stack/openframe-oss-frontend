'use client';

import { useMdUp } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useManhattanCentreStore } from './manhattan-centre-store';
import { useManhattanDock } from './manhattan-dock-context';

/**
 * Where New Chat on a page starts the new chat in the chat column beside it, the page kept
 * (CU-17tkuw6dvzc): the Manhattan v2 centre with two columns, on a window known to be wide
 * enough. There it returns what puts the column on screen for the new chat (`split`, and
 * Start Work's "What to ask Mingo?" answer let go), for `useComposerLauncherDrain`'s
 * `showColumnForNewChat`. Elsewhere `undefined`, and the new chat goes home, as before: one
 * column has no Start Work in it without a chat, a phone's chat is its own page, the
 * viewport is not known before the media query answers, and the Mingo-first shell has no
 * column.
 */
export function useShowColumnForNewChat(): (() => void) | undefined {
  const manhattan = useManhattanDock();
  const mdUp = useMdUp();
  const compact = useManhattanCentreStore(s => s.compact);
  const setChatView = useManhattanCentreStore(s => s.setChatView);
  const setWhatToAskInColumn = useManhattanCentreStore(s => s.setWhatToAskInColumn);

  if (!manhattan || mdUp !== true || compact) return undefined;
  return () => {
    setWhatToAskInColumn(false);
    setChatView('split');
  };
}
