'use client';

import { AiSettings } from '@/app/(app)/settings/ai-settings/components/ai-settings-view';
import { useAppModeRedirect } from '@/app/hooks/use-app-mode-redirect';
import { isSaasTenantMode } from '@/lib/app-mode';
import { routes } from '@/lib/routes';

/**
 * Mingo › Customization: how Mingo answers the technicians and how Fae looks and answers the customers' people (the
 * Settings card's first two tabs, unchanged inside). An OSS tenant has no Mingo: there it is the dashboard.
 */
export default function MingoCustomizationPage() {
  const mingo = isSaasTenantMode();
  useAppModeRedirect(mingo ? null : routes.dashboard);

  if (!mingo) return null;
  return <AiSettings page="mingo-customization" />;
}
