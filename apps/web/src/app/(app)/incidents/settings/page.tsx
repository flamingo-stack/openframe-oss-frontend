'use client';

import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { notFound } from 'next/navigation';
import { useIncidentGroupsGate } from '../hooks/use-incidents-gate';
import { TenantIncidentSettings } from '../incident-settings/tenant-incident-settings';

/** `/incidents/settings`: the tenant's Incident Settings, with grouped incidents (`incident-groups`). */
export default function IncidentSettingsPage() {
  const gate = useIncidentGroupsGate();
  // Only a definitive "off" 404s (`notFound()` throws — see `use-feature-flag.ts`).
  if (gate === 'off') notFound();
  return (
    <LoadingWhen loading={gate === 'loading'}>
      <TenantIncidentSettings />
    </LoadingWhen>
  );
}
