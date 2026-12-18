'use client';

import { useCopyToClipboard, useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useCallback } from 'react';
import { isAppShell } from '@/lib/platform';
import { runtimeEnv } from '@/lib/runtime-config';

const COPY_FAILED_TITLE = "Couldn't copy the link";

/**
 * Where this workspace lives on the web, or null while that is unknown. It is the TENANT HOST: a shell serves the
 * bundle from its own origin (`tauri://localhost`, `http://tauri.localhost` on Windows, `capacitor://localhost`), which
 * nothing outside that install can resolve, so only a browser falls back to the page's origin.
 */
function webOrigin(): string | null {
  const origin = (runtimeEnv.tenantHostUrl() || (isAppShell() ? '' : window.location.origin)).replace(/\/+$/, '');
  return /^https?:\/\//.test(origin) ? origin : null;
}

interface CopyAppLinkWords {
  successTitle?: string;
  successDescription: string;
}

/**
 * Copies a page of this app as a link to paste somewhere else: the page's path (from `routes`) on the workspace's web
 * address, with toast feedback. `copied` is true for two seconds after a copy.
 */
export function useCopyAppLink(words: CopyAppLinkWords) {
  const { toast } = useToast();
  const { copy, copied } = useCopyToClipboard({ ...words, errorTitle: COPY_FAILED_TITLE });

  // Stable: Mingo's chat engine keeps the callback in its config.
  const copyLink = useCallback(
    (path: string) => {
      const origin = webOrigin();
      // A link that is not http(s) cannot travel: say so rather than put something unusable on the clipboard.
      if (!origin) {
        toast({
          title: COPY_FAILED_TITLE,
          description: 'This app does not know its workspace address yet.',
          variant: 'destructive',
        });
        return;
      }
      const url = `${origin}${path}`;
      // Clipboard access is refused outside a secure context: showing the URL lets the reader select it by hand.
      void copy(url, { errorDescription: url });
    },
    [copy, toast],
  );

  return { copyLink, copied };
}
