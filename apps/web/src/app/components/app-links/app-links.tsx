'use client';

import {
  type AppLink,
  type AppLinkAction,
  type AppLinkParams,
  type AppLinkTarget,
  appLinkEnvironmentOfApp,
  appLinkInBrowserUrl,
  appLinkTransport,
} from '@flamingo-stack/openframe-frontend-core/app-links';
import { Button, showToast } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { desktopOsOf, detectVisitorOs } from '@flamingo-stack/openframe-frontend-core/utils';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect } from 'react';
import { useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';
import { chooseDesktopApp, rememberWorkspace } from '@/lib/app-links/app-link-memory';
import { linkedRoute } from '@/lib/app-links/linked-pages';
import { clearWaitingAppLink, onAppLinkArrived, readWaitingAppLink } from '@/lib/app-links/waiting-app-link';
import { launchDesktopApp } from '@/lib/desktop-auth-return';
import { canOpenFaeApp, openFaeApp } from '@/lib/fae-app';
import { isAppShell } from '@/lib/platform';
import { type AppLinkResult, trackAppLinkOpened } from '@/lib/posthog/posthog-events';
import { routes } from '@/lib/routes';
import { runtimeEnv } from '@/lib/runtime-config';
import { ConfirmDialog } from '../shared/confirm-dialog';
import { useAppLinksStore } from './app-links-store';

/** Resolves when `subscribe` says it is done, or when a later link takes this one's place (`superseded`). */
function settled(subscribe: (done: () => void) => () => void, superseded?: AbortSignal): Promise<void> {
  // One already aborted never says so again.
  if (superseded?.aborted) return Promise.resolve();
  return new Promise(resolve => {
    let stop = () => {};
    const done = () => {
      stop();
      superseded?.removeEventListener('abort', done);
      resolve();
    };
    stop = subscribe(done);
    superseded?.addEventListener('abort', done);
  });
}

/**
 * Writes the command and waits until the message box took it: until then a reload would lose it, so the link still
 * waits. A later link takes the command back, so a message box that opens late writes nothing nobody asked for any more.
 */
async function draftTaken(text: string, superseded?: AbortSignal): Promise<void> {
  const launcher = useMingoLauncherStore;
  launcher.getState().draftToMingo({ text });
  const ours = launcher.getState().dockRequest;
  await settled(done => launcher.subscribe(({ dockRequest }) => dockRequest !== ours && done()), superseded);
  if (launcher.getState().dockRequest === ours) launcher.getState().consumeDockRequest();
}

/** Offers a link of another workspace in the browser and waits for the answer: until then a reload would lose it. */
async function offeredElsewhere(link: AppLink, superseded?: AbortSignal): Promise<void> {
  useAppLinksStore.getState().setElsewhere(link);
  await settled(done => useAppLinksStore.subscribe(({ elsewhere }) => elsewhere !== link && done()), superseded);
  if (useAppLinksStore.getState().elsewhere === link) useAppLinksStore.getState().setElsewhere(null);
}

interface FollowContext {
  push: (route: string) => void;
  hasMingo: boolean;
  /** Says why a link brought nothing. */
  notify: (title: string, description: string) => void;
  /** Aborted when a later link takes this one's place. */
  superseded?: AbortSignal;
}

/** What following a link did, for the event; the parameters are never reported. */
type Followed = Exclude<AppLinkResult, 'other_workspace'>;

/** One entry per action of the registry: a new action does not compile until it is handled here. */
const FOLLOW: {
  [A in AppLinkAction]: (params: AppLinkParams<A>, context: FollowContext) => Followed | Promise<Followed>;
} = {
  'ai/playbook': async ({ name }, { hasMingo, notify, superseded }) => {
    if (!hasMingo) {
      notify(
        'Mingo is not available to you',
        'This link writes a command for Mingo. Ask your administrator for access.',
      );
      return 'refused';
    }
    await draftTaken(name, superseded);
    return 'opened';
  },
  'ticket/view': ({ id }, { push }) => {
    push(routes.tickets.dialog(id));
    return 'opened';
  },
  'device/view': ({ id }, { push }) => {
    push(routes.devices.details(id));
    return 'opened';
  },
  'page/view': ({ path }, { push, notify }) => {
    const route = linkedRoute(path);
    if (!route) {
      notify('This page does not open from a link', 'Open it from the menu instead.');
      return 'refused';
    }
    push(route);
    return 'opened';
  },
};

function follow(link: AppLink, context: FollowContext): Followed | Promise<Followed> {
  // A link with nothing in it, or from a newer version: opening the app was all there was to do.
  if (!link.action) return link.understood ? 'opened' : 'refused';
  // The registry ties each action to its parameters; the lookup by a union cannot say so.
  const handler = FOLLOW[link.action] as (
    params: AppLinkTarget['params'],
    context: FollowContext,
  ) => Followed | Promise<Followed>;
  return handler(link.params, context);
}

/** A link that went on in the browser of a computer the desktop app runs on: it can still open there. */
function offerDesktopApp(link: AppLink): void {
  if (isAppShell() || !link.action) return;
  const url = appLinkTransport(
    link,
    desktopOsOf(detectVisitorOs(navigator.userAgent, { maxTouchPoints: navigator.maxTouchPoints })),
  );
  if (!url) return;
  const openThere = () => {
    chooseDesktopApp();
    launchDesktopApp(url);
  };
  showToast({
    title: 'Opened in your browser',
    description: (
      <Button variant="link" size="wrap" onClick={openThere}>
        Open in the desktop app
      </Button>
    ),
    duration: 10_000,
    // Not in the usual corner: it would cover the message box the link just wrote into, and its Send button.
    position: 'top-center',
  });
}

function workspaceHost(): string {
  try {
    return new URL(runtimeEnv.tenantHostUrl() || window.location.origin).hostname;
  } catch {
    return window.location.hostname;
  }
}

/** The waiting link being followed in this document: a remount does not follow it twice, a later one replaces it. */
let following: { address: string; superseded: AbortController } | null = null;

/**
 * Follows open links inside the app: the one that waits here (`lib/app-links/waiting-app-link.ts`), and one clicked on
 * a page of ours. A link never does anything by itself: it opens a page, or writes a command the person sends.
 *
 * `ready`: a signed-in, unlocked workspace past its setup, with the person's access known. Until then a link waits.
 */
export function AppLinks({ ready, hasMingo }: { ready: boolean; hasMingo: boolean }) {
  const { push } = useRouter();
  const { toast } = useToast();
  const clicked = useAppLinksStore(state => state.clicked);
  const setClicked = useAppLinksStore(state => state.setClicked);
  const elsewhere = useAppLinksStore(state => state.elsewhere);
  const setElsewhere = useAppLinksStore(state => state.setElsewhere);

  /** What following it here did, or null for a link that was not for here. */
  const open = useCallback(
    async (link: AppLink, superseded?: AbortSignal): Promise<Followed | null> => {
      if (link.app === 'fae') {
        if (canOpenFaeApp()) openFaeApp(link);
        else
          toast({ title: 'Fae runs on your work computer', description: 'Open this link on a computer that has Fae.' });
        return null;
      }
      if (link.tenant && link.tenant !== workspaceHost()) {
        trackAppLinkOpened(link, 'other_workspace');
        await offeredElsewhere(link, superseded);
        return null;
      }
      const result = await follow(link, {
        push,
        hasMingo,
        notify: (title, description) => toast({ title, description }),
        superseded,
      });
      if (!superseded?.aborted) trackAppLinkOpened(link, result);
      return result;
    },
    [push, toast, hasMingo],
  );

  /** A link whose page threw: say so, and count it as followed, or every reload would fail on it again. */
  const failed = useCallback(
    (link: AppLink, error: unknown) => {
      console.error('[App links] the link could not be followed:', error);
      trackAppLinkOpened(link, 'refused');
      toast({ title: 'This link could not be opened', description: 'Open the page from the menu instead.' });
    },
    [toast],
  );

  useEffect(() => {
    if (!ready) return undefined;
    rememberWorkspace();
    const followWaiting = async () => {
      const waiting = readWaitingAppLink();
      if (!waiting || following?.address === waiting.address) return;
      following?.superseded.abort();
      const superseded = new AbortController();
      const mine = { address: waiting.address, superseded };
      following = mine;
      try {
        const result = await open(waiting.link, superseded.signal);
        if (superseded.signal.aborted) return;
        clearWaitingAppLink(waiting);
        if (result === 'opened') offerDesktopApp(waiting.link);
      } catch (error) {
        clearWaitingAppLink(waiting);
        failed(waiting.link, error);
      } finally {
        if (following === mine) following = null;
      }
    };
    void followWaiting();
    return onAppLinkArrived(() => void followWaiting());
  }, [ready, open, failed]);

  useEffect(() => {
    if (!ready || !clicked) return;
    setClicked(null);
    open(clicked).catch((error: unknown) => failed(clicked, error));
  }, [ready, clicked, setClicked, open, failed]);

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
      onConfirm={() => {
        if (!elsewhere) return;
        const environment = appLinkEnvironmentOfApp(elsewhere.tenant) ?? 'production';
        window.open(appLinkInBrowserUrl(elsewhere, environment), '_blank', 'noopener,noreferrer');
        setElsewhere(null);
      }}
    />
  );
}
