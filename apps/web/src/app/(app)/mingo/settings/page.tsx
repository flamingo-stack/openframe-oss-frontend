'use client';

import { useAppModeRedirect } from '@/app/hooks/use-app-mode-redirect';
import { isSaasTenantMode } from '@/lib/app-mode';
import { routes } from '@/lib/routes';
import { MingoSettingsView } from './mingo-settings-view';

/** Mingo › Settings (`MingoSettingsView`). An OSS tenant has no Mingo: there it is the dashboard. */
export default function MingoSettingsPage() {
  const mingo = isSaasTenantMode();
  useAppModeRedirect(mingo ? null : routes.dashboard);

  if (!mingo) return null;
  return <MingoSettingsView />;
}
