/** What following an open link does in this app: it opens a page, or writes a command the person sends. Nothing else. */
import { type AppLink, commandOf, isCommandLink } from '@flamingo-stack/openframe-frontend-core/app-links';
import { useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';
import { linkedRoute } from '@/lib/app-links/linked-route';
import { canOpenFaeApp, openFaeApp } from '@/lib/fae-app';
import { trackAppLinkOpened } from '@/lib/posthog/posthog-events';
import { runtimeEnv } from '@/lib/runtime-config';
import { useAppLinksStore } from './app-links-store';

export interface FollowContext {
  push: (route: string) => void;
  hasMingo: boolean;
  /** Says why a link brought nothing. */
  notify: (title: string, description: string) => void;
  /** Aborted when a later link takes this one's place. */
  superseded?: AbortSignal;
}

/** This workspace's host. */
export function workspaceHost(): string {
  try {
    return new URL(runtimeEnv.tenantHostUrl() || window.location.origin).hostname;
  } catch {
    return window.location.hostname;
  }
}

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
  const store = useAppLinksStore;
  store.getState().setElsewhere(link);
  await settled(done => store.subscribe(({ elsewhere }) => elsewhere !== link && done()), superseded);
  if (store.getState().elsewhere === link) store.getState().setElsewhere(null);
}

/** Opens what the link names, and answers whether it did. */
async function openHere(link: AppLink, { push, hasMingo, notify, superseded }: FollowContext): Promise<boolean> {
  // A link with no address: opening the app was all there was to do.
  if (!link.address) return true;
  const command = commandOf(link);
  if (command && !hasMingo) {
    notify('Mingo is not available to you', 'This link writes a command for Mingo. Ask your administrator for access.');
    return false;
  }
  if (command) {
    await draftTaken(command, superseded);
    return true;
  }
  const route = isCommandLink(link) ? null : linkedRoute(link.address);
  if (!route) {
    notify('This link does not open a page', 'It may need a newer version of OpenFrame. Open the page from the menu.');
    return false;
  }
  push(route);
  return true;
}

/** Follows a link, once. Answers whether it opened something in this window. */
export async function followAppLink(link: AppLink, context: FollowContext): Promise<boolean> {
  if (link.app === 'fae') {
    if (canOpenFaeApp()) openFaeApp(link);
    else context.notify('Fae runs on your work computer', 'Open this link on a computer that has Fae.');
    return false;
  }
  if (link.tenant && link.tenant !== workspaceHost()) {
    trackAppLinkOpened(link, 'other_workspace');
    await offeredElsewhere(link, context.superseded);
    return false;
  }
  try {
    const opened = await openHere(link, context);
    if (!context.superseded?.aborted) trackAppLinkOpened(link, opened ? 'opened' : 'refused');
    return opened;
  } catch (error) {
    // A page that threw. Said and counted as followed, or every reload would fail on it again.
    console.error('[App links] the link could not be followed:', error);
    trackAppLinkOpened(link, 'refused');
    context.notify('This link could not be opened', 'Open the page from the menu instead.');
    return false;
  }
}
