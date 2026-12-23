'use client';

import { Download02Icon, Send01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { useIsMobileShell } from '@/app/hooks/use-is-mobile-shell';
import { useDownloadInstaller } from '../hooks/use-installer-files';
import type { InstallerPlatform } from '../utils/device-command-utils';
import { INSTALLER_NOT_AVAILABLE_MESSAGE } from '../utils/installer-files';
import { RevokeAllFiles } from './revoke-all-files';
import { SendToClientDialog } from './send-to-client-dialog';

interface InstallerFilePanelProps {
  /** '' while no customer is chosen. */
  organizationId: string;
  customerName: string;
  platform: InstallerPlatform;
  /** Whether Send to Client is offered (`installer-file-send-to-client`). */
  canSend: boolean;
}

/**
 * New Device's Installer File method: the customer's installer, downloaded here or sent to the client as a link, and
 * Revoke All Files. Once the backend refuses because the tenant's name looks like a brand, both actions stay off while
 * the panel is shown and say why: the refusal is the tenant's, so every other customer gets it too.
 */
export function InstallerFilePanel({ organizationId, customerName, platform, canSend }: InstallerFilePanelProps) {
  const [unavailable, setUnavailable] = useState(false);
  const [sending, setSending] = useState(false);
  const markUnavailable = () => setUnavailable(true);
  const download = useDownloadInstaller({ onUnavailable: markUnavailable });

  const noCustomer = organizationId === '';
  // A mobile shell cannot save a file, and a phone cannot run this one: there the client gets a link.
  const canDownload = !useIsMobileShell();

  return (
    <div className="flex flex-col gap-[var(--spacing-system-mf)]">
      <div className="flex flex-wrap gap-[var(--spacing-system-sf)]">
        {canDownload && (
          <Button
            type="button"
            variant="accent"
            leftIcon={<Download02Icon className="h-5 w-5" />}
            loading={download.isPending}
            disabled={noCustomer || unavailable}
            onClick={() => download.mutate({ organizationId, platform })}
          >
            Download Installer
          </Button>
        )}
        {canSend && (
          <Button
            type="button"
            variant="outline"
            leftIcon={<Send01Icon className="h-5 w-5" />}
            disabled={noCustomer || unavailable}
            onClick={() => setSending(true)}
          >
            Send to Client
          </Button>
        )}
      </div>
      {unavailable ? (
        <p role="alert" className="text-ods-error text-h6">
          {INSTALLER_NOT_AVAILABLE_MESSAGE}
        </p>
      ) : (
        <p className="text-ods-text-secondary text-h6">
          Anyone with this {canSend ? 'file or link' : 'file'} can add devices to {customerName} until you click Revoke
          All Files.
        </p>
      )}
      <RevokeAllFiles organizationId={organizationId} customerName={customerName} />
      {sending && (
        <SendToClientDialog
          organizationId={organizationId}
          customerName={customerName}
          onClose={() => setSending(false)}
          onUnavailable={markUnavailable}
        />
      )}
    </div>
  );
}
