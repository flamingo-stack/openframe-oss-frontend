'use client';

import { type TabItem, TabNavigation } from '@flamingo-stack/openframe-frontend-core';
import { useRouter } from 'next/navigation';
import { presentationFor } from '@/lib/exhaustive-map';
import { useOsPatchingGate } from '../os-updates/shared/use-os-patching-gate';
import { SOFTWARE_SECTIONS, type SoftwareSection, type SoftwareSectionId } from './software-sections';

const SOFTWARE_TABS: TabItem[] = Object.entries<SoftwareSection>(SOFTWARE_SECTIONS).map(([id, section]) => ({
  id,
  label: section.label,
  icon: section.icon,
  badge: section.badge,
}));

/** The tabs without OS & Updates, for a tenant without OS patching. */
const TABS_WITHOUT_OS = SOFTWARE_TABS.filter(tab => tab.id !== 'os');

interface SoftwareTabNavigationProps {
  activeTab: SoftwareSectionId;
}

/**
 * Top-level switcher between the Software pages. They are separate routes,
 * not `?tab=` views of one page, so this is pure navigation — no tab state and
 * no tab-owned components.
 */
export function SoftwareTabNavigation({ activeTab }: SoftwareTabNavigationProps) {
  const router = useRouter();
  // Which tabs there are depends on the os-patching flag: until it answers the strip draws its loading form, so it
  // neither guesses "off" nor grows a tab later. OS & Updates' own page knows the answer already.
  const osPatching = useOsPatchingGate();
  const tabs = osPatching === 'on' || activeTab === 'os' ? SOFTWARE_TABS : TABS_WITHOUT_OS;
  const loading = osPatching === 'loading' && activeTab !== 'os';

  const handleTabChange = (tabId: string) => {
    const href = presentationFor(SOFTWARE_SECTIONS, tabId)?.href;
    if (tabId !== activeTab && href) router.push(href);
  };

  return (
    <div className="px-[var(--spacing-system-l)]">
      <TabNavigation
        urlSync={false}
        activeTab={activeTab}
        tabs={tabs}
        onTabChange={handleTabChange}
        loading={loading}
        skeletonCount={SOFTWARE_TABS.length}
      />
    </div>
  );
}
