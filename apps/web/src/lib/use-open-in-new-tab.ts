'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { isDesktopShell } from './platform';

/**
 * Opens a URL in a new tab for every caller that resolves it first (a file's short-lived inline link, signed per
 * click), with a toast when it cannot be had. Call it from the click itself, without awaiting anything before it.
 *
 * In a browser the tab is opened at once, inside the click: a `window.open` after the round trip counts as a popup,
 * which browsers block. The tab is pointed at the URL when it arrives, and closed when it does not. `noopener` is not
 * passed, because with it the browser returns no handle to point; the link back is cut on the tab instead.
 *
 * The desktop shell denies a blank tab and opens a new window's URL in the system browser, so there the URL is opened
 * once it is known (as `openBillingInBrowser` does). A browser that blocked the tab gets the same second try. Not
 * `openDeferredTab()`: it paints a checkout placeholder, and with no tab it navigates the app window itself.
 */
export function useOpenInNewTab(): (resolveUrl: () => Promise<string | null | undefined>) => Promise<void> {
  const { toast } = useToast();

  return async resolveUrl => {
    const tab = isDesktopShell() ? null : window.open('', '_blank');
    if (tab) tab.opener = null;

    try {
      const url = await resolveUrl();
      if (!url) throw new Error('No URL returned');
      if (tab) tab.location.href = url;
      else window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      tab?.close();
      toast({
        title: 'Open Failed',
        description: err instanceof Error ? err.message : 'Failed to open the file',
        variant: 'destructive',
      });
    }
  };
}
