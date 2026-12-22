'use client';

import { useSearchParams } from 'next/navigation';
import { AiSettings } from '@/app/(app)/settings/ai-settings/components/ai-settings-view';
import { usePageFallback } from '@/app/components/page-fallback-context';
import { useAppModeRedirect } from '@/app/hooks/use-app-mode-redirect';
import { aiSettingsRedirect } from '@/lib/ai-settings-new-place';
import { isSaasTenantMode } from '@/lib/app-mode';

/**
 * The Settings card's Guardrails & AI Settings: an OSS tenant's page. On a SaaS tenant each tab has a page of its own
 * (Mingo › Customization, Mingo › Settings, Settings › Device Guardrails; CU-17tkuw6h6eq), and an old address forwards
 * to its tab's, the edit form open when it asked for it. A load is sent there before it reaches the page (`proxy.ts`);
 * this is for what the proxy does not see, the native shells' static export. On the way the page slot's stand-in
 * shows, never this page.
 */
export default function AiSettingsPage() {
  const moved = isSaasTenantMode();
  const searchParams = useSearchParams();
  const fallback = usePageFallback();
  useAppModeRedirect(moved ? aiSettingsRedirect(searchParams) : null);

  if (moved) return fallback;
  return <AiSettings />;
}
