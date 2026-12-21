'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { pluralize } from '@/lib/pluralize';
import { useActiveInstallerFiles, useRevokeAllInstallerFiles } from '../hooks/use-installer-files';

interface RevokeAllFilesProps {
  /** '' while no customer is chosen. */
  organizationId: string;
  customerName: string;
}

/**
 * How many installer files and links of the customer still work, and Revoke All Files: after a confirmation every one
 * of them stops working at once, while the devices they added stay. Off when none works, and while no customer is
 * chosen; on when the count could not be read, so a revoke never waits on it.
 */
export function RevokeAllFiles({ organizationId, customerName }: RevokeAllFilesProps) {
  const [confirming, setConfirming] = useState(false);
  const active = useActiveInstallerFiles(organizationId);
  const revoke = useRevokeAllInstallerFiles();

  const count = active.data;
  const countText =
    count === undefined ? null : count === 0 ? 'No active installer files' : pluralize(count, 'active installer file');

  const confirm = () => revoke.mutate({ organizationId, customerName }, { onSettled: () => setConfirming(false) });

  return (
    <div className="flex flex-wrap items-center justify-between gap-[var(--spacing-system-sf)] border-t border-ods-border pt-[var(--spacing-system-mf)]">
      <p className="text-ods-text-secondary text-h6" aria-live="polite">
        {countText}
      </p>
      <Button
        type="button"
        variant="outline"
        size="small"
        disabled={organizationId === '' || count === 0}
        onClick={() => setConfirming(true)}
      >
        Revoke All Files
      </Button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Revoke All Files"
        description={`Revoke all installer files for ${customerName}? Files and links already sent stop working. Devices already added stay.`}
        confirmLabel="Revoke All Files"
        variant="destructive"
        isPending={revoke.isPending}
        onConfirm={confirm}
      />
    </div>
  );
}
