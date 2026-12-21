'use client';

import { InteractiveSkeleton, TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { Copy02Icon, Download02Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, LoadingWhen, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCopyToClipboard, useVisitorOs } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useSyncExternalStore } from 'react';
import type { InstallerPlatform } from '@/app/(app)/devices/utils/device-command-utils';
import {
  fetchInstallerLinkInfo,
  INSTALLER_TOKEN_PATTERN,
  InstallerLinkError,
  installerFileUrl,
} from './installer-link';

const PLATFORM_NAME: Record<InstallerPlatform, string> = { windows: 'Windows', macos: 'Mac' };

/** Who the page names when the backend sent an empty name. */
const FALLBACK_SENDER = 'your IT provider';

/** The sender at the start of a sentence: only the fallback is ours to capitalise, never an MSP's own name. */
function senderAsSubject(sender: string): string {
  return sender === FALLBACK_SENDER ? 'Your IT provider' : sender;
}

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
    queryKey: ['installer-link', token],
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
      return <Notice title="Too many attempts" text="Wait a minute, then reload this page." />;
    }
    return (
      <Notice title="This page could not load" text="Check your connection, then try again.">
        <Button type="button" variant="outline" className="self-start" onClick={() => void info.refetch()}>
          Try Again
        </Button>
      </Notice>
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

interface InstallerDownloadProps {
  token: string;
  sender: string;
  platform: InstallerPlatform;
}

function InstallerDownload({ token, sender, platform }: InstallerDownloadProps) {
  const loading = useLoadingScope();
  const other: InstallerPlatform = platform === 'windows' ? 'macos' : 'windows';

  return (
    <>
      <h1 className="text-ods-text-primary text-h2">
        {loading ? (
          <TextLineSkeleton as="span" type="h2" lines={2} className="w-full" />
        ) : (
          `${senderAsSubject(sender)} wants to install OpenFrame on this computer`
        )}
      </h1>

      <div className="flex flex-col items-start gap-[var(--spacing-system-xsf)]">
        {loading ? (
          <InteractiveSkeleton.Button className="w-56" />
        ) : (
          <Button href={installerFileUrl(token, platform)} download leftIcon={<Download02Icon className="h-5 w-5" />}>
            Download for {PLATFORM_NAME[platform]}
          </Button>
        )}
        {loading ? (
          <TextLineSkeleton type="h6" className="w-48" />
        ) : (
          <Button href={installerFileUrl(token, other)} download variant="link" size="compact" noPaddingX>
            Download for {PLATFORM_NAME[other]} instead
          </Button>
        )}
      </div>

      <ol className="flex list-decimal flex-col gap-[var(--spacing-system-xxs)] pl-[var(--spacing-system-mf)] text-ods-text-secondary text-h4">
        <li>Download the installer.</li>
        <li>Open it and allow it (Yes on Windows, your password on a Mac).</li>
        <li>Click Install.</li>
      </ol>

      {/* Attackers send remote-management links in phishing: the page tells a client who did not ask what to do. */}
      <p className="text-ods-text-secondary text-h6">
        {loading ? (
          <TextLineSkeleton as="span" type="h6" className="w-80" />
        ) : (
          `Didn't expect this link? Don't download anything. Contact ${sender}.`
        )}
      </p>
    </>
  );
}

/** A phone or tablet: the installer runs on a computer, so the visitor takes the link there. */
function OpenOnComputer({ sender }: { sender: string }) {
  const { copy } = useCopyToClipboard({
    successDescription: 'Link copied to clipboard',
    errorDescription: 'Could not copy the link',
  });

  return (
    <Notice
      title="Open this link on your computer"
      text={`The installer runs on the Windows PC or Mac that ${sender} looks after, not on a phone or tablet.`}
    >
      <Button
        type="button"
        variant="outline"
        className="self-start"
        leftIcon={<Copy02Icon className="h-5 w-5" />}
        onClick={() => void copy(window.location.href)}
      >
        Copy Link
      </Button>
    </Notice>
  );
}

function LinkNotValid() {
  return <Notice title="This link is no longer valid." text="Ask your IT provider for a new one." />;
}

function Notice({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <>
      <header className="flex flex-col gap-[var(--spacing-system-xsf)]">
        <h1 className="text-ods-text-primary text-h2">{title}</h1>
        <p className="text-ods-text-secondary text-h4">{text}</p>
      </header>
      {children}
    </>
  );
}
