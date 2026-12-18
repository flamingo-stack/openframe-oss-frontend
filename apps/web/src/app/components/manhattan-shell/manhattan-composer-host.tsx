'use client';

import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';

/** Where the composer is: the dock under the page, or the bottom of the chat column. */
export type ManhattanComposerPlace = 'page' | 'column';

/**
 * The Manhattan v2 composer moves between two places with the work-area mode: the
 * bottom of the chat column (`chat`, `split`) and the dock under the page (`page`).
 * It must not remount on the way (plan C1): the draft, the staged context and the
 * uploads live in the session's one `EmbeddableChat`.
 *
 * So React renders it ONCE, through a portal, into a host element this module owns, and
 * the active slot moves that element (the DOM node, not the React tree) into itself.
 * React never sees the move: the portal's container is the same node wherever it hangs.
 */
interface ComposerHostStore {
  host: HTMLDivElement | null;
  /** The host has hung in a slot once: the portal renders from then on (its first layout reads a laid-out box). */
  attached: boolean;
  /** The slot the host hangs in now; `null` before the first one takes it. */
  place: ManhattanComposerPlace | null;
  attach: (place: ManhattanComposerPlace) => void;
}

/**
 * The element inside the host that had focus when its slot let it go. Detaching a node blurs
 * whatever is focused in it (focus falls to `<body>`), so the slot that takes the host next
 * focuses it again: after the first send from a page's composer in one column, the caret stays
 * in the message box and Esc still stops the reply (CU-17tkuw6fxar). Kept for the commit the
 * move happens in only: a slot that takes the host later must not pull focus back to it.
 */
let focusedOnDetach: HTMLElement | null = null;

function noteFocusInside(host: HTMLElement) {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !host.contains(active)) return;
  focusedOnDetach = active;
  // The new slot's layout effect runs in the same commit, before any microtask.
  queueMicrotask(() => {
    if (focusedOnDetach === active) focusedOnDetach = null;
  });
}

function restoreFocusInside(host: HTMLElement) {
  const target = focusedOnDetach;
  focusedOnDetach = null;
  if (!target || !host.contains(target)) return;
  // Only where the move dropped it: focus that went somewhere on purpose stays there.
  const active = document.activeElement;
  if (active && active !== document.body) return;
  target.focus({ preventScroll: true });
}

const useComposerHostStore = create<ComposerHostStore>()(set => ({
  host: typeof document === 'undefined' ? null : document.createElement('div'),
  attached: false,
  place: null,
  attach: place => set({ attached: true, place }),
}));

/**
 * The slot the composer hangs in, for what draws it differently there (its side inset). Known on
 * the dock's first render: the portal renders only once a slot holds the host.
 */
export function useManhattanComposerPlace(): ManhattanComposerPlace | null {
  return useComposerHostStore(s => s.place);
}

/** Renders `children` (the dock) once, into the moving host. Keep it mounted for the session. */
export function ManhattanComposerPortal({ children }: { children: ReactNode }) {
  const host = useComposerHostStore(s => s.host);
  const attached = useComposerHostStore(s => s.attached);
  if (!host || !attached) return null;
  return createPortal(children, host);
}

/**
 * A place the composer can be. The active one holds the host; exactly one slot is
 * active at a time (the caller derives both from the same mode). The old slot lets go
 * in its effect cleanup, which React runs before the new slot's effect in the same commit,
 * and the new slot gives back the focus the move took (`focusedOnDetach`).
 */
export function ManhattanComposerSlot({
  place,
  active,
  className,
}: {
  place: ManhattanComposerPlace;
  active: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const host = useComposerHostStore(s => s.host);
  const attach = useComposerHostStore(s => s.attach);
  useLayoutEffect(() => {
    const slot = ref.current;
    if (!active || !host || !slot) return undefined;
    slot.appendChild(host);
    restoreFocusInside(host);
    attach(place);
    return () => {
      if (host.parentNode !== slot) return;
      noteFocusInside(host);
      slot.removeChild(host);
    };
  }, [active, host, attach, place]);
  return <div ref={ref} className={className} data-composer-slot={active ? 'active' : undefined} />;
}
