import {
  BracketSquareCheckIcon,
  Parcel02Icon,
  TerminalMonitorIcon,
  Refresh02HrIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { ComponentType } from 'react';
import { BETA_BADGE } from '@/lib/beta-badge';
import { routes } from '@/lib/routes';

export interface SoftwareSection {
  label: string;
  href: string;
  icon: ComponentType<{ className?: string }>;
  /** The stamp after the tab's label. */
  badge?: string;
}

/**
 * The Software pages the section switcher moves between. The label is
 * both the switcher's tab and the page's own title.
 */
export const SOFTWARE_SECTIONS = {
  all: { label: 'All Software', href: routes.software.list, icon: Parcel02Icon },
  // Only with `os-patching` on (`SoftwareTabNavigation` leaves it out otherwise). The device page's OS tab glyph.
  os: { label: 'OS & Updates', href: routes.software.os, icon: TerminalMonitorIcon, badge: BETA_BADGE },
  actions: { label: 'Software Actions', href: routes.software.actions, icon: Refresh02HrIcon },
  // The same glyph as the device page's Vulnerabilities tab.
  vulnerabilities: { label: 'Vulnerabilities', href: routes.software.vulnerabilities, icon: BracketSquareCheckIcon },
} satisfies Record<string, SoftwareSection>;

export type SoftwareSectionId = keyof typeof SOFTWARE_SECTIONS;
