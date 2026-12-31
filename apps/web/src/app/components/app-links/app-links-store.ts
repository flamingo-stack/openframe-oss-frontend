import type { AppLink } from '@flamingo-stack/openframe-frontend-core/app-links';
import { create } from 'zustand';
import { readOpenLink } from '@/lib/app-links/site';

interface AppLinksStore {
  /** A link clicked inside the app, for `AppLinks` to follow in place. */
  clicked: AppLink | null;
  setClicked: (clicked: AppLink | null) => void;
  /** A link for another workspace, offered in the browser. */
  elsewhere: AppLink | null;
  setElsewhere: (elsewhere: AppLink | null) => void;
}

export const useAppLinksStore = create<AppLinksStore>()(set => ({
  clicked: null,
  setClicked: clicked => set({ clicked }),
  elsewhere: null,
  setElsewhere: elsewhere => set({ elsewhere }),
}));

/** Follow `href` here when it is an open link: a page inside OpenFrame never leaves for the launch page. */
export function followInPlace(href: string): boolean {
  const link = readOpenLink(href);
  if (!link) return false;
  useAppLinksStore.getState().setClicked(link);
  return true;
}
