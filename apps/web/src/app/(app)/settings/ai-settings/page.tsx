'use client';

import { useSearchParams } from 'next/navigation';
import { AiSettings } from '@/app/(app)/settings/ai-settings/components/ai-settings-view';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * `?edit=true` opens the page in edit mode (the customers' "Edit Default Appearance" links here). That mode only changes
 * the tenant's settings, so it needs Settings Manage (RBAC): without it the link shows the access message rather than
 * an editor whose Save the backend refuses. The page itself needs Settings View (`layout.tsx`); its Edit draws its own
 * requirement.
 */
export default function AiSettingsPage() {
  const editLink = useSearchParams().get('edit') === 'true';
  if (!editLink) return <AiSettings />;
  return (
    <AreaGate permission="SETTINGS_MANAGE">
      <AiSettings />
    </AreaGate>
  );
}
