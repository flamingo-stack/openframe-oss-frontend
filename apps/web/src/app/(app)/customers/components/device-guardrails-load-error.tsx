'use client';

import { LoadError } from '@flamingo-stack/openframe-frontend-core/components/ui';

interface DeviceGuardrailRead {
  name: string;
  hasFailed: boolean;
  retry: () => void;
}

/** Names the device guardrails that could not be read, and asks for those again; the others stay on screen. */
export function DeviceGuardrailsLoadError({ reads }: { reads: readonly DeviceGuardrailRead[] }) {
  const failed = reads.filter(read => read.hasFailed);
  if (failed.length === 0) return null;
  return (
    <LoadError
      message={`Couldn't load the ${failed.map(read => read.name).join(' and ')}. The service may be temporarily unavailable.`}
      onRetry={() => {
        for (const read of failed) read.retry();
      }}
    />
  );
}
