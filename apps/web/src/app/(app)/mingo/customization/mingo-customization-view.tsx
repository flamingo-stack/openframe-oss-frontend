'use client';

import { useSearchParams } from 'next/navigation';
import { MINGO_CUSTOMIZATION_TABS } from '@/app/(app)/settings/ai-settings/components/ai-settings-tabs';
import { AiSettings } from '@/app/(app)/settings/ai-settings/components/ai-settings-view';
import {
  mingoCustomizationHrefOf,
  mingoCustomizationViewOf,
} from '@/app/(app)/settings/ai-settings/mingo-customization-views';

/**
 * Mingo › Customization: how Mingo answers the technicians (its tab) and how Fae looks and answers the customers'
 * people (Fae's, `?tab=fae`): the Settings card's first two tabs, unchanged inside. A section's own page: no breadcrumbs.
 */
export function MingoCustomizationView() {
  const searchParams = useSearchParams();

  return (
    <AiSettings
      title="Customization"
      subtitle="How Mingo answers your technicians and how Fae looks and answers your customers’ people."
      subPage={false}
      tabs={MINGO_CUSTOMIZATION_TABS}
      urlTab={mingoCustomizationViewOf(searchParams.get('tab'))}
      tabHref={mingoCustomizationHrefOf}
    />
  );
}
