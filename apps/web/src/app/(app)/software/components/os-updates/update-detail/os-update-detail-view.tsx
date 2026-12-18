'use client';

import { useState } from 'react';
import { RevealTogether } from '@/app/components/shared/reveal-together';
import { OsUpdateDetailContent } from './os-update-detail-content';
import { OsUpdateDevicesSection } from './os-update-devices';

/** `/software/os/update?id=` — one OS update (design U2): its record above, its devices below, each its own read, shown in one step:
 * the update's notice (exploited, skipped) is known only with the update, and would push a devices table already shown. */
export function OsUpdateDetailView({ osUpdateId, loading }: { osUpdateId: string; loading: boolean }) {
  // An id that names no update: "Update not found" alone, with no devices section under it.
  const [missing, setMissing] = useState(false);
  return (
    <RevealTogether>
      <div className="flex w-full flex-col gap-[var(--spacing-system-l)]">
        <OsUpdateDetailContent osUpdateId={osUpdateId} loading={loading} onMissing={() => setMissing(true)} />
        {!missing && <OsUpdateDevicesSection osUpdateId={osUpdateId} loading={loading} />}
      </div>
    </RevealTogether>
  );
}
