'use client';

import { type OpenFrameDropZone, useOpenFrameDropZone } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { create } from 'zustand';

/**
 * Where the composer dock takes dropped files (its tray's `onAddFiles`), for the pages that stand where an open
 * chat's thread would. On an open chat the thread above the composer is a drop zone (the lib's), but Mingo's home and
 * Start Work are the app's own pages, drawn with no thread (`threadContainer` is `null` there), so they take the drop
 * themselves through this. Unset while the dock has no chat up or `mingo-chat-attachments` is off: no zone at all.
 */
interface DockFileDropStore {
  addFiles: ((files: File[]) => void) | undefined;
  setAddFiles: (addFiles: ((files: File[]) => void) | undefined) => void;
}

export const useDockFileDropStore = create<DockFileDropStore>()(set => ({
  addFiles: undefined,
  setAddFiles: addFiles => set({ addFiles }),
}));

/** A drop zone into the dock's tray: spread `handlers` on a `relative` element holding an `OpenFrameDropOverlay`. */
export function useDockFileDropZone(): OpenFrameDropZone {
  return useOpenFrameDropZone(useDockFileDropStore(s => s.addFiles));
}
