'use client';

import { Copy02Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCopyToClipboard } from '@flamingo-stack/openframe-frontend-core/hooks';
import { InstallerLinkNotice } from './installer-link-notice';

/** A phone or tablet: the installer runs on a computer, so the visitor takes the link there. */
export function OpenOnComputer({ sender }: { sender: string }) {
  const { copy } = useCopyToClipboard({
    successDescription: 'Link copied to clipboard',
    errorDescription: 'Could not copy the link',
  });

  return (
    <InstallerLinkNotice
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
    </InstallerLinkNotice>
  );
}
