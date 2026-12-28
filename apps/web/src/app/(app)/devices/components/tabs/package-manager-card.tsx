import type { InfoCardData } from '@flamingo-stack/openframe-frontend-core';
import { Tag } from '@flamingo-stack/openframe-frontend-core';
import { ToolBadge } from '@flamingo-stack/openframe-frontend-core/components';
import {
  ChocolateyLogoGreyIcon,
  HomebrewLogoGreyIcon,
  WingetLogoGreyIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { formatRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ComponentType, ReactNode } from 'react';
import { EmptyValue } from '@/app/components/shared/empty-value';
import { PackageManagerType } from '@/generated/schema-enums';
import { parseInstant } from '@/lib/graphql-scalars';
import { getPackageManagerFooter } from '../../utils/agent-footer';
import type { PackageManagerCard } from '../../utils/package-manager-cards';
import { getAgentStatusTag, InstalledStatus, TOOL_ROW_LABELS } from './tool-card-rows';

/** Each package manager's grey mark, as the integrated tools' marks are drawn. */
const PACKAGE_MANAGER_ICON: Record<PackageManagerType, ComponentType<{ size?: number }>> = {
  [PackageManagerType.CHOCO]: ChocolateyLogoGreyIcon,
  [PackageManagerType.WINGET]: WingetLogoGreyIcon,
  [PackageManagerType.BREW]: HomebrewLogoGreyIcon,
};

/**
 * The rows of a package manager's card: Tool, then Status Installed, Version and Updated (when its version arrived on
 * the device, not when it last reported), or Status PENDING while OpenFrame installs it. Every card, the pending one
 * too, carries the "Approved by Flamingo" footer. An installed manager reported without a version (an agent older than
 * the version report) keeps its Version row with the empty mark, so the card does not read as broken. On an archived
 * device it says nothing about being installed.
 */
export function packageManagerCardData(card: PackageManagerCard, archived = false): InfoCardData {
  const Icon = PACKAGE_MANAGER_ICON[card.type];
  const items: Array<{ label?: string; value: ReactNode }> = [
    { label: TOOL_ROW_LABELS.tool, value: <ToolBadge label={card.label} icon={Icon ? <Icon size={16} /> : null} /> },
  ];
  if (card.pending) {
    const pending = getAgentStatusTag('pending');
    items.push({ label: TOOL_ROW_LABELS.status, value: <Tag label={pending.label} variant={pending.variant} /> });
  } else {
    if (!archived) items.push({ label: TOOL_ROW_LABELS.status, value: <InstalledStatus /> });
    items.push({ label: TOOL_ROW_LABELS.version, value: card.version ?? <EmptyValue /> });
  }
  const changedAt = card.versionChangedAt ? parseInstant(card.versionChangedAt) : null;
  if (changedAt) items.push({ label: TOOL_ROW_LABELS.updated, value: formatRelativeTime(changedAt) });
  // InfoCard models `value` as a string; these rows carry a badge and a tag (see agentCardData in agents-tab).
  return { items: items as InfoCardData['items'], footer: getPackageManagerFooter(card.type) };
}
