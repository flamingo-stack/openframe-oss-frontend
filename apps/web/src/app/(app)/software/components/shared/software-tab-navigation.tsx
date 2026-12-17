'use client';

import { type TabItem, TabNavigation } from '@flamingo-stack/openframe-frontend-core';
import { useRouter } from 'next/navigation';
import { presentationFor } from '@/lib/exhaustive-map';
import { useOsPatchingGate } from '../os-updates/shared/use-os-patching-gate';
import { SOFTWARE_SECTIONS, type SoftwareSectionId } from './software-sections';

const SOFTWARE_TABS: TabItem[] = Object.entries(SOFTWARE_SECTIONS).map(([id, section]) => ({
  id,
  label: section.label,
  icon: section.icon,
}));

/** The tabs without OS & Updates, for a tenant without OS patching (and until its flag answers). */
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
  // The OS & Updates tab appears once its flag says on; its own page is the only one that draws it before that.
  const osPatching = useOsPatchingGate();
  const tabs = osPatching === 'on' || activeTab === 'os' ? SOFTWARE_TABS : TABS_WITHOUT_OS;

  const handleTabChange = (tabId: string) => {
    const href = presentationFor(SOFTWARE_SECTIONS, tabId)?.href;
    if (tabId !== activeTab && href) router.push(href);
  };

  return (
    <div className="px-[var(--spacing-system-l)]">
      <TabNavigation urlSync={false} activeTab={activeTab} tabs={tabs} onTabChange={handleTabChange} />
    </div>
  );
}
