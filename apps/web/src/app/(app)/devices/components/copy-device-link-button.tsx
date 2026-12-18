'use client';

import { MediaSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { CheckIcon, Link01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCopyAppLink } from '@/app/hooks/use-copy-app-link';
import { useIsDesktopShell } from '@/app/hooks/use-is-desktop-shell';
import { routes } from '@/lib/routes';

/**
 * Copies the device page's web link. Desktop app only: a browser has the address bar for that, so there it is nothing.
 * The link is the page itself, without the open tab. While the device is read it draws its skeleton.
 */
export function CopyDeviceLinkButton({ deviceId }: { deviceId: string }) {
  const loading = useLoadingScope();
  const desktopShell = useIsDesktopShell();
  const { copyLink, copied } = useCopyAppLink({ successDescription: 'Device link copied to clipboard' });

  if (!desktopShell) return null;
  if (loading) return <MediaSkeleton.Icon size="sm" className="shrink-0" />;
  return (
    <button
      type="button"
      onClick={() => copyLink(routes.devices.details(deviceId))}
      aria-label="Copy device link"
      className="inline-flex shrink-0 rounded-sm text-ods-text-secondary transition-colors hover:text-ods-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ods-focus"
    >
      {copied ? <CheckIcon size={24} className="text-ods-accent" /> : <Link01Icon size={24} />}
    </button>
  );
}
