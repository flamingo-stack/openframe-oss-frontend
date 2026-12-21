'use client';

import { Button, LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useVisitorOs } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import type { InstallerPlatform } from '@/app/(app)/devices/utils/device-command-utils';
import { InstallerDownload } from './installer-download';
import {
  FALLBACK_SENDER,
  fetchInstallerLinkInfo,
  INSTALLER_TOKEN_PATTERN,
  InstallerLinkError,
  installerLinkQueryKeys,
} from './installer-link';
import { InstallerLinkNotice } from './installer-link-notice';
import { OpenOnComputer } from './open-on-computer';

/** The token does not change while the page is open: the URL is fixed. */
function subscribe(): () => void {
  return () => {};
}

/** The link's token, read on the hydrated client: undefined in the prerender, null when the URL has none. */
function useInstallerToken(): string | null | undefined {
  return useSyncExternalStore(
    subscribe,
    () => new URLSearchParams(window.location.search).get('token'),
    () => undefined,
  );
}

/**
 * The visitor's computer, through the core lib's one detection rule: null until hydrated, `mobile` for a phone or a
 * tablet (an iPad included), and Windows for any other system the installer does not exist for.
 */
function useClientPlatform(): InstallerPlatform | 'mobile' | null {
  const { known, os } = useVisitorOs();
  if (!known) return null;
  if (os === 'ios' || os === 'android') return 'mobile';
  return os === 'mac' ? 'macos' : 'windows';
}

/**
 * The public installer page a Send to Client link opens (`/install/?token=…`): no login, no app chrome. It names the
 * MSP that sent it and offers the installer for this computer, with a link to the other platform's. A revoked or
 * unknown link says so; a phone is told to open the link on the computer.
 */
export function InstallerLinkView() {
  const token = useInstallerToken();
  const platform = useClientPlatform();
  const valid = token != null && INSTALLER_TOKEN_PATTERN.test(token);
  const info = useQuery({
    queryKey: installerLinkQueryKeys.info(token ?? ''),
    queryFn: () => fetchInstallerLinkInfo(token ?? ''),
    enabled: valid,
    retry: false,
    staleTime: Infinity,
  });

  if (token !== undefined && !valid) return <LinkNotValid />;
  if (info.isError) {
    const status = info.error instanceof InstallerLinkError ? info.error.status : 0;
    if (status === 404) return <LinkNotValid />;
    if (status === 429) {
      return <InstallerLinkNotice title="Too many attempts" text="Wait a minute, then reload this page." />;
    }
    return (
      <InstallerLinkNotice title="This page could not load" text="Check your connection, then try again.">
        <Button type="button" variant="outline" className="self-start" onClick={() => void info.refetch()}>
          Try Again
        </Button>
      </InstallerLinkNotice>
    );
  }

  const sender = info.data?.mspName || FALLBACK_SENDER;
  if (platform === 'mobile' && info.data) return <OpenOnComputer sender={sender} />;

  return (
    <LoadingWhen
      loading={info.isPending || platform === null}
      label="Loading the installer"
      // The region element holds the page's parts: it carries their spacing.
      className="flex flex-col gap-[var(--spacing-system-lf)]"
    >
      <InstallerDownload token={token ?? ''} sender={sender} platform={platform === 'macos' ? 'macos' : 'windows'} />
    </LoadingWhen>
  );
}

function LinkNotValid() {
  return <InstallerLinkNotice title="This link is no longer valid." text="Ask your IT provider for a new one." />;
}
