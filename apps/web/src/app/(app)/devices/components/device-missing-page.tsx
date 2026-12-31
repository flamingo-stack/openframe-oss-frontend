'use client';

import { NotFoundError } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { DEVICE_RECORD } from '@/app/components/shared/page-records';

/** A remote page (Remote Shell, Remote Desktop, File Manager) of a device out of a limited person's reach. */
export function DeviceMissingPage({ title }: { title: string }) {
  return (
    <PageLoadFailure title={title} className="px-[var(--spacing-system-l)]">
      <NotFoundError message={DEVICE_RECORD.missing} />
    </PageLoadFailure>
  );
}
