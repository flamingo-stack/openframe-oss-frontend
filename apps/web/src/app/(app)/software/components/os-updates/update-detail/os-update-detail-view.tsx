'use client';

import { OsUpdateDetailContent } from './os-update-detail-content';
import { OsUpdateDevicesSection } from './os-update-devices';

/** `/software/os/update?id=` — one OS update (design U2): its record above, its devices below, each its own island. */
export function OsUpdateDetailView({ osUpdateId, loading }: { osUpdateId: string; loading: boolean }) {
  return (
    <div className="flex w-full flex-col gap-[var(--spacing-system-l)]">
      <OsUpdateDetailContent osUpdateId={osUpdateId} loading={loading} />
      <OsUpdateDevicesSection osUpdateId={osUpdateId} loading={loading} />
    </div>
  );
}
