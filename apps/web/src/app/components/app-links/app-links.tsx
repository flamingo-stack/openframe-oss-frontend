'use client';

import { appLinkInBrowserUrl } from '@flamingo-stack/openframe-frontend-core/app-links';
import { ownSite } from '@/lib/app-links/site';
import { ConfirmDialog } from '../shared/confirm-dialog';
import { useAppLinksStore } from './app-links-store';
import { workspaceHost } from './follow-app-link';
import { useFollowAppLinks } from './use-follow-app-links';

/** Follows open links (`useFollowAppLinks`), and asks about one that is for another workspace. */
export function AppLinks(props: { ready: boolean; hasMingo: boolean }) {
  useFollowAppLinks(props);
  const elsewhere = useAppLinksStore(state => state.elsewhere);
  const setElsewhere = useAppLinksStore(state => state.setElsewhere);

  const openInBrowser = () => {
    if (elsewhere) window.open(appLinkInBrowserUrl(elsewhere, ownSite()), '_blank', 'noopener,noreferrer');
    setElsewhere(null);
  };

  return (
    <ConfirmDialog
      open={elsewhere !== null}
      onOpenChange={() => setElsewhere(null)}
      title="This link is for another workspace"
      description={
        // Only with a link in hand: the pages are also rendered at build time, where there is no address to read.
        elsewhere && (
          <>
            It opens in <strong>{elsewhere.tenant}</strong>. You are signed in to {workspaceHost()}.
          </>
        )
      }
      confirmLabel="Open in Browser"
      cancelLabel="Stay Here"
      onConfirm={openInBrowser}
    />
  );
}
