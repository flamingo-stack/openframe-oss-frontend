'use client';

import { AiSettings } from '@/app/(app)/settings/ai-settings/components/ai-settings-view';
import { useAppModeRedirect } from '@/app/hooks/use-app-mode-redirect';
import { isSaasTenantMode } from '@/lib/app-mode';
import { routes } from '@/lib/routes';

/**
 * Mingo › Settings: what Fae may do for the customers' people, by default (the Settings card's Fae guardrails tab,
 * unchanged inside). An OSS tenant has no Mingo: there it is the dashboard.
 */
export default function MingoSettingsPage() {
  const mingo = isSaasTenantMode();
  useAppModeRedirect(mingo ? null : routes.dashboard);

  if (!mingo) return null;
  return <AiSettings page="mingo-settings" />;
}
