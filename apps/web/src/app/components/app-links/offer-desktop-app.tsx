import { type AppLink, appLinkTransport } from '@flamingo-stack/openframe-frontend-core/app-links';
import { Button, showToast } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { desktopOsOf, detectVisitorOs } from '@flamingo-stack/openframe-frontend-core/utils';
import { forgetAlways } from '@/lib/app-links/app-link-memory';
import { launchDesktopApp } from '@/lib/desktop-auth-return';
import { isAppShell } from '@/lib/platform';

/** A link that went on in the browser of a computer the desktop app runs on: it can still open there. */
export function offerDesktopApp(link: AppLink): void {
  if (isAppShell() || !link.address) return;
  const { userAgent, maxTouchPoints } = navigator;
  const url = appLinkTransport(link, desktopOsOf(detectVisitorOs(userAgent, { maxTouchPoints })));
  if (!url) return;
  const openThere = () => {
    forgetAlways();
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
