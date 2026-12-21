'use client';

import { DeviceTypeTile } from '@flamingo-stack/openframe-frontend-core/components/features';
import { ValueText } from '@/app/components/shared/value-text';

/** The device beside its type's tile, as every device table of OS patching draws it. A null name is still loading. */
export function DeviceNameCell({ type, name }: { type: string | null | undefined; name: string | null }) {
  return (
    <div className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
      <DeviceTypeTile type={type} />
      <ValueText value={name} />
    </div>
  );
}
