import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo } from 'react';
import { rememberWorkspace } from '@/lib/app-links/app-link-memory';
import { clearWaitingAppLink, onAppLinkArrived, readWaitingAppLink } from '@/lib/app-links/waiting-app-link';
import { useAppLinksStore } from './app-links-store';
import { type FollowContext, followAppLink } from './follow-app-link';
import { offerDesktopApp } from './offer-desktop-app';

/** The waiting link being followed in this document: a remount does not follow it twice, a later one replaces it. */
let following: { address: string; superseded: AbortController } | null = null;

async function followWaiting(context: FollowContext): Promise<void> {
  const waiting = readWaitingAppLink();
  if (!waiting || following?.address === waiting.address) return;
  following?.superseded.abort();
  const mine = { address: waiting.address, superseded: new AbortController() };
  following = mine;
  const { signal } = mine.superseded;
  const opened = await followAppLink(waiting.link, { ...context, superseded: signal });
  if (signal.aborted) return;
  following = null;
  clearWaitingAppLink(waiting);
  if (opened) offerDesktopApp(waiting.link);
}

/**
 * Follows open links inside the app: the one that waits here (`lib/app-links/waiting-app-link.ts`), and one clicked on
 * a page of ours.
 *
 * `ready`: a signed-in, unlocked workspace past its setup, with the person's access known. Until then a link waits.
 */
export function useFollowAppLinks({ ready, hasMingo }: { ready: boolean; hasMingo: boolean }): void {
  const { push } = useRouter();
  const { toast } = useToast();
  const clicked = useAppLinksStore(state => state.clicked);
  const setClicked = useAppLinksStore(state => state.setClicked);
  const context = useMemo<FollowContext>(
    () => ({ push, hasMingo, notify: (title, description) => toast({ title, description }) }),
    [push, hasMingo, toast],
  );

  useEffect(() => {
    if (!ready) return undefined;
    rememberWorkspace();
    void followWaiting(context);
    return onAppLinkArrived(() => void followWaiting(context));
  }, [ready, context]);

  useEffect(() => {
    if (!ready || !clicked) return;
    setClicked(null);
    void followAppLink(clicked, context);
  }, [ready, clicked, setClicked, context]);
}
