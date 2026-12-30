'use client';

import { EditLinkGate } from '@/app/components/access/edit-link-gate';
import { useAppModeRedirect } from '@/app/hooks/use-app-mode-redirect';
import { isSaasTenantMode } from '@/lib/app-mode';
import { routes } from '@/lib/routes';
import { MingoSettingsView } from './mingo-settings-view';

/**
 * Mingo › Settings (`MingoSettingsView`). An OSS tenant has no Mingo: there it is the dashboard. The edit
 * form by link (`?edit=true`) needs Settings Manage and every customer (RBAC, `EditLinkGate`).
 */
export default function MingoSettingsPage() {
  const mingo = isSaasTenantMode();
  useAppModeRedirect(mingo ? null : routes.dashboard);

  if (!mingo) return null;
  return (
    <EditLinkGate permission="SETTINGS_MANAGE">
      <MingoSettingsView />
    </EditLinkGate>
  );
}
