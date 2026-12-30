'use client';

import {
  type AppLink,
  type AppLinkAction,
  type AppLinkParams,
  type AppLinkTarget,
  appLinkEnvironmentOfApp,
  appLinkInBrowserUrl,
} from '@flamingo-stack/openframe-frontend-core/app-links';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect } from 'react';
import { useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';
import { rememberWorkspace } from '@/lib/app-links/app-link-memory';
import { clearWaitingAppLink, onAppLinkArrived, readWaitingAppLink } from '@/lib/app-links/waiting-app-link';
import { canOpenFaeApp, openFaeApp } from '@/lib/fae-app';
import { type AppLinkResult, trackAppLinkOpened } from '@/lib/posthog/posthog-events';
import { routes } from '@/lib/routes';
import { runtimeEnv } from '@/lib/runtime-config';
import { ConfirmDialog } from '../shared/confirm-dialog';
import { useAppLinksStore } from './app-links-store';

/** Resolves once the message box took the draft: until then a reload would lose it, so the link still waits. */
function draftTaken(text: string): Promise<void> {
  useMingoLauncherStore.getState().draftToMingo({ text });
  const ours = useMingoLauncherStore.getState().dockRequest;
  return new Promise(resolve => {
    const stop = useMingoLauncherStore.subscribe(({ dockRequest }) => {
      if (dockRequest === ours) return;
      stop();
      resolve();
    });
  });
}

interface FollowContext {
  push: (route: string) => void;
  hasMingo: boolean;
  /** Says why a link brought nothing. */
  notify: (title: string, description: string) => void;
}

/** What following a link did, for the event; the parameters are never reported. */
type Followed = Exclude<AppLinkResult, 'other_workspace'>;

/** One entry per action of the registry: a new action does not compile until it is handled here. */
const FOLLOW: {
  [A in AppLinkAction]: (params: AppLinkParams<A>, context: FollowContext) => Followed | Promise<Followed>;
} = {
  'ai/playbook': async ({ name }, { hasMingo, notify }) => {
    if (!hasMingo) {
      notify(
        'Mingo is not available to you',
        'This link writes a command for Mingo. Ask your administrator for access.',
      );
      return 'refused';
    }
    await draftTaken(name);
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

function workspaceHost(): string {
  try {
    return new URL(runtimeEnv.tenantHostUrl() || window.location.origin).hostname;
  } catch {
    return window.location.hostname;
  }
}

/** The waiting link being followed in this document, so a remount does not follow it twice. */
let followingWaiting = false;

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

  const open = useCallback(
    async (link: AppLink) => {
      if (link.app === 'fae') {
        if (canOpenFaeApp()) openFaeApp(link);
        else
          toast({ title: 'Fae runs on your work computer', description: 'Open this link on a computer that has Fae.' });
        return;
      }
      if (link.tenant && link.tenant !== workspaceHost()) {
        setElsewhere(link);
        trackAppLinkOpened(link, 'other_workspace');
        return;
      }
      const result = await follow(link, {
        push,
        hasMingo,
        notify: (title, description) => toast({ title, description }),
      });
      trackAppLinkOpened(link, result);
    },
    [push, toast, hasMingo, setElsewhere],
  );

  useEffect(() => {
    if (!ready) return undefined;
    rememberWorkspace();
    const followWaiting = async () => {
      if (followingWaiting) return;
      followingWaiting = true;
      try {
        // Again until none waits: one may arrive while another is followed.
        for (let waiting = readWaitingAppLink(); waiting; waiting = readWaitingAppLink()) {
          await open(waiting.link);
          clearWaitingAppLink(waiting);
        }
      } finally {
        followingWaiting = false;
      }
    };
    void followWaiting();
    return onAppLinkArrived(() => void followWaiting());
  }, [ready, open]);

  useEffect(() => {
    if (!ready || !clicked) return;
    setClicked(null);
    void open(clicked);
  }, [ready, clicked, setClicked, open]);

  return (
    <ConfirmDialog
      open={elsewhere !== null}
      onOpenChange={() => setElsewhere(null)}
      title="This link is for another workspace"
      description={
        <>
          It opens in <strong>{elsewhere?.tenant}</strong>. You are signed in to {workspaceHost()}.
        </>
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
