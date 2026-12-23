'use client';

import { InteractiveSkeleton, TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { Download02Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { InstallerPlatform } from '@/app/(app)/devices/utils/device-command-utils';
import { installerFileUrl, senderAsSubject } from './installer-link';

const PLATFORM_NAME: Record<InstallerPlatform, string> = { windows: 'Windows', macos: 'Mac' };

interface InstallerDownloadProps {
  token: string;
  sender: string;
  platform: InstallerPlatform;
}

/** The installer page's offer: who sent it, this computer's installer and the other one, the steps, and the warning. */
export function InstallerDownload({ token, sender, platform }: InstallerDownloadProps) {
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
