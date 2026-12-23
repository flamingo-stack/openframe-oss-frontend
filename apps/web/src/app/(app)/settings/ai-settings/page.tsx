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
 * to its tab's, the edit form open when it asked for it. The page does it, on a load, an in-app navigation and in the
 * native shells' static export alike: `proxy.ts` takes no new redirects (OFFE-017). App mode is known on the server
 * and before the first paint, so on the way the page slot's stand-in shows, never this page.
 */
export default function AiSettingsPage() {
  const moved = isSaasTenantMode();
  const searchParams = useSearchParams();
  const fallback = usePageFallback();
  useAppModeRedirect(moved ? aiSettingsRedirect(searchParams) : null);

  if (moved) return fallback;
  return <AiSettings />;
}
