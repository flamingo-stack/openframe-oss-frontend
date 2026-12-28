'use client';

import { InfoCard, type InfoCardData, normalizeOSType, Tag } from '@flamingo-stack/openframe-frontend-core';
import { ToolBadge } from '@flamingo-stack/openframe-frontend-core/components';
import { isArchiveLifecycle } from '@flamingo-stack/openframe-frontend-core/components/features';
import { TerminalBrowserIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { LoadingItems, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  formatRelativeTime,
  getToolLabel,
  normalizeToolTypeWithFallback,
} from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';
import { EMPTY_CARD } from '@/app/components/shared/info-card-loading';
import { isSaasTenantMode } from '@/lib/app-mode';
import { formatDateTime } from '@/lib/format-date';
import { useDevicePackageManagers } from '../../hooks/device-package-managers';
import { useWindowsMdmGate } from '../../mdm/hooks/use-windows-mdm-gate';
import {
  MAC_OS_MDM_NOTICE,
  type MdmMenuSource,
  type MdmNotEnrolledNotice,
  mdmNotice,
} from '../../mdm/utils/mdm-presentation';
import type { Device, InstalledAgent, ToolConnection } from '../../types/device.types';
import { getAgentFooter } from '../../utils/agent-footer';
import { packageManagerCards } from '../../utils/package-manager-cards';
import {
  getExpectedAgentTypes,
  getToolConnectionDisplayStatus,
  getUnsupportedTool,
  type ToolConnectionDisplayStatus,
} from '../../utils/tool-connection-status';
import { packageManagerCardData } from './package-manager-card';
import { TabEmptyState } from './tab-empty-state';
import { getAgentStatusTag, InstalledStatus, mdmNotSupportedRow, TOOL_ROW_LABELS } from './tool-card-rows';

interface AgentsTabProps {
  device: Device;
  /** A Windows PC's MDM state as the page reads it; null off Windows, not read yet or with Windows MDM off. */
  mdm?: MdmMenuSource | null;
}

const agentTypeToToolType: Record<string, string> = {
  'fleetmdm-agent': 'FLEET_MDM',
  'meshcentral-agent': 'MESHCENTRAL',
  'openframe-chat': 'OPENFRAME_CHAT',
  'openframe-client': 'OPENFRAME_CLIENT',
  osqueryd: 'OSQUERY',
};

/** The tools that report a live status (their cards carry a status tag, Last Seen and ID). */
const AGENT_TYPES_WITH_STATUS = new Set(['FLEET_MDM', 'MESHCENTRAL']);

type ToolSectionId = 'openframe' | 'integrated';

/**
 * The tab's sections of agent-installed tools, in order, each with its tools in their card order (Figma: OPENFRAME
 * TOOLS, then INTEGRATED TOOLS; the caption face sets the case). The package managers follow in a section of their own.
 */
const TOOL_SECTIONS: ReadonlyArray<{ id: ToolSectionId; title: string; toolTypes: readonly string[] }> = [
  { id: 'openframe', title: 'OpenFrame Tools', toolTypes: ['OPENFRAME_CLIENT', 'OPENFRAME_CHAT'] },
  { id: 'integrated', title: 'Integrated Tools', toolTypes: ['FLEET_MDM', 'MESHCENTRAL', 'OSQUERY'] },
];

const PACKAGE_MANAGERS_TITLE = 'Package Managers';

/** Every listed tool type in card order, across the sections. */
const TOOL_ORDER = TOOL_SECTIONS.flatMap(section => section.toolTypes);

/** A tool's section: OpenFrame's own apps (any OPENFRAME_* type, a new one too), every other tool is integrated. */
function toolSection(toolType: string): ToolSectionId {
  return toolType.startsWith('OPENFRAME_') ? 'openframe' : 'integrated';
}

/** A tool's place in the card order; a type not listed comes after the listed ones. */
function toolRank(toolType: string): number {
  const index = TOOL_ORDER.indexOf(toolType);
  return index === -1 ? TOOL_ORDER.length : index;
}

/** The rows a reported tool's card shows: a live tool's status block, or Installed for one with no live status. */
function toolRowLabels(toolType: string): string[] {
  const { tool, status, lastSeen, id, version, updated } = TOOL_ROW_LABELS;
  return AGENT_TYPES_WITH_STATUS.has(toolType)
    ? [tool, status, lastSeen, id, version, updated]
    : [tool, status, version, updated];
}

/**
 * The sections the tab draws while the device is read, with the loaded order of cards. The tool list has no page
 * size: a typical device reports one card per tool type the platform knows, each with the rows that tool's loaded
 * card shows and its real footer.
 */
const TOOL_SECTION_SKELETONS = TOOL_SECTIONS.map(section => ({
  id: section.id,
  title: section.title,
  cards: section.toolTypes.map(toolType => ({
    rows: toolRowLabels(toolType),
    title: false,
    footer: getAgentFooter(toolType) ?? false,
  })),
}));

function getAgentDisplayStatus(
  toolType: string,
  connection: ToolConnection | null | undefined,
): ToolConnectionDisplayStatus {
  switch (toolType) {
    case 'FLEET_MDM':
    case 'MESHCENTRAL':
      return getToolConnectionDisplayStatus(connection);
    default:
      return 'offline';
  }
}

function formatTimestamp(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const d = new Date(value);
  return d.getTime() > 0 ? formatDateTime(d) : undefined;
}

function formatRelative(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const d = new Date(value);
  return d.getTime() > 0 ? formatRelativeTime(d) : undefined;
}

type CombinedAgent = {
  agentType: string;
  version: string | undefined;
  toolType: string;
  agentToolId: string | undefined;
  hasConnection: boolean;
  isPlaceholder: boolean;
  status: ToolConnectionDisplayStatus;
  lastSeen: string | undefined;
  lastFetched: string | undefined;
  updatedAt: string | undefined;
};

/** The agents that do not run where Fleet does not: osquery ships inside the Fleet agent, and Orbit starts it. */
const FLEET_BUNDLED_TOOL_TYPES = new Set(['FLEET_MDM', 'OSQUERY']);

/** One card per installed agent, tool connection and expected agent not reported yet, in the tab's card order. */
function combineAgents(device: Device): CombinedAgent[] {
  const toolConnections = Array.isArray(device?.toolConnections) ? device.toolConnections : [];
  const installedAgents = Array.isArray(device?.installedAgents) ? device.installedAgents : [];

  // An OS below Fleet's minimum: Fleet and the osquery it bundles show Not supported whatever their connection
  // says (a Fleet that still runs there is about to be removed), never Pending.
  const fleetUnsupported = getUnsupportedTool(device, 'FLEET_MDM') !== undefined;
  const supportAware = (toolType: string, status: ToolConnectionDisplayStatus): ToolConnectionDisplayStatus =>
    fleetUnsupported && FLEET_BUNDLED_TOOL_TYPES.has(toolType) ? 'not-supported' : status;

  const connectionMap = new Map<string, ToolConnection>();
  toolConnections.forEach((tc: ToolConnection) => {
    connectionMap.set(tc.toolType, tc);
  });

  const combinedAgents: CombinedAgent[] = installedAgents.map((agent: InstalledAgent) => {
    const mappedToolType = agentTypeToToolType[agent.agentType];
    const connection = mappedToolType ? connectionMap.get(mappedToolType) : null;

    const toolType = mappedToolType || agent.agentType.toUpperCase().replace(/-/g, '_');
    return {
      agentType: agent.agentType,
      version: agent.version,
      toolType,
      agentToolId: connection?.agentToolId,
      hasConnection: !!connection,
      isPlaceholder: false,
      status: supportAware(toolType, getAgentDisplayStatus(toolType, connection)),
      lastSeen: connection?.lastSeen,
      lastFetched: connection?.lastFetched,
      updatedAt: agent.updatedAt as string | undefined,
    };
  });

  toolConnections.forEach((tc: ToolConnection) => {
    const hasInstalledAgent = installedAgents.some(
      (agent: InstalledAgent) => agentTypeToToolType[agent.agentType] === tc.toolType,
    );

    if (!hasInstalledAgent) {
      combinedAgents.push({
        agentType: tc.toolType.toLowerCase().replace(/_/g, '-'),
        version: undefined,
        toolType: tc.toolType,
        agentToolId: tc.agentToolId,
        hasConnection: true,
        isPlaceholder: false,
        status: supportAware(tc.toolType, getAgentDisplayStatus(tc.toolType, tc)),
        lastSeen: tc.lastSeen,
        lastFetched: tc.lastFetched,
        // lastSyncAt is dead on the backend (never written on normal syncs) — the
        // "Updated" line falls back to lastFetched via showStatusBlock instead.
        updatedAt: undefined,
      });
    }
  });

  // An expected agent that has not reported yet keeps its slot as a pending card,
  // rather than being absent until its first installed-agent / tool-connection row lands.
  getExpectedAgentTypes(device, isSaasTenantMode()).forEach(agentType => {
    const toolType = agentTypeToToolType[agentType];
    if (combinedAgents.some(agent => agent.toolType === toolType)) return;

    combinedAgents.push({
      agentType,
      version: undefined,
      toolType,
      agentToolId: undefined,
      hasConnection: false,
      isPlaceholder: true,
      status: supportAware(toolType, 'pending'),
      lastSeen: undefined,
      lastFetched: undefined,
      updatedAt: undefined,
    });
  });

  // The design's order by tool type, whichever source reported the tool (an installed-agent row, a tool connection
  // alone, an expected slot): a connection-only MeshCentral still sits between Fleet and Osquery. Types outside the
  // list follow by name; equal types tie-break on the upstream agentToolId so they never reorder by API response order.
  combinedAgents.sort(
    (a, b) =>
      toolRank(a.toolType) - toolRank(b.toolType) ||
      a.toolType.localeCompare(b.toolType) ||
      (a.agentToolId ?? '').localeCompare(b.agentToolId ?? ''),
  );
  return combinedAgents;
}

/**
 * The rows and footer one agent-installed tool's card shows. An OpenFrame app's Tool row is its name alone (Figma has no
 * mark there); an integrated tool's carries its mark. On an archived device a tool with no live status says nothing
 * about being installed: the device is being torn down. `notEnrolled` closes the Fleet card with why its device cannot
 * be in MDM: Fleet is the tool that enrolls it.
 */
function agentCardData(
  agent: CombinedAgent,
  archived: boolean,
  notEnrolled: MdmNotEnrolledNotice | null,
): InfoCardData {
  const toolType = normalizeToolTypeWithFallback(agent.toolType);
  const statusConfig = getAgentStatusTag(agent.status);
  // A placeholder shows its pending status whatever the agent: openframe-chat
  // has no live status once installed, but it is still installing here.
  // An agent its OS does not support says so whatever its type: osquery has no live status, but is not running here.
  const showStatusBlock =
    agent.isPlaceholder ||
    agent.status === 'not-supported' ||
    (AGENT_TYPES_WITH_STATUS.has(agent.toolType) &&
      (agent.status != null || agent.lastSeen != null || agent.lastFetched != null));
  const installed = !showStatusBlock && !AGENT_TYPES_WITH_STATUS.has(agent.toolType) && !archived;

  // InfoCard's own row type says `value: string | string[]`, but the card
  // renders whatever it is handed and these rows carry ReactNodes (Tag,
  // ToolBadge). Widened locally rather than cast at the call site so each
  // push below is still checked against a real shape.
  const items: Array<{ label?: string; value: ReactNode; copyable?: boolean; icon?: ReactNode }> = [
    {
      label: TOOL_ROW_LABELS.tool,
      value: toolSection(agent.toolType) === 'openframe' ? getToolLabel(toolType) : <ToolBadge toolType={toolType} />,
    },
  ];

  if (showStatusBlock && agent.status != null) {
    items.push({
      label: TOOL_ROW_LABELS.status,
      value: <Tag label={statusConfig.label} variant={statusConfig.variant} />,
    });
  } else if (installed) {
    items.push({ label: TOOL_ROW_LABELS.status, value: <InstalledStatus /> });
  }

  const lastSeen = showStatusBlock ? formatTimestamp(agent.lastSeen) : undefined;
  if (lastSeen) items.push({ label: TOOL_ROW_LABELS.lastSeen, value: lastSeen });

  if (agent.agentToolId) items.push({ label: TOOL_ROW_LABELS.id, value: agent.agentToolId, copyable: true });
  if (agent.version) items.push({ label: TOOL_ROW_LABELS.version, value: agent.version });

  const updated = formatRelative(agent.updatedAt) ?? (showStatusBlock ? formatRelative(agent.lastFetched) : undefined);
  if (updated) items.push({ label: TOOL_ROW_LABELS.updated, value: updated });

  if (notEnrolled && agent.toolType === 'FLEET_MDM') items.push(mdmNotSupportedRow(notEnrolled.hint));

  // The cast is what the loose `any[]` used to be, now confined to the
  // one boundary that needs it: InfoCard's props model `value` as a
  // string, and these rows are Tags and badges.
  return { items: items as InfoCardData['items'], footer: getAgentFooter(agent.toolType) };
}

export function AgentsTab({ device, mdm = null }: AgentsTabProps) {
  const loading = useLoadingScope();
  const mdmGate = useWindowsMdmGate();
  // The tab's own read, outside the device poll. Not read yet, refused by an older backend, or failed before its first
  // answer: no section. A failed refetch keeps the last answer.
  const { data: packageManagers } = useDevicePackageManagers(device?.machineId);

  if (loading) {
    // The data is not touched: each slot is a card with no rows, drawn in its tool's loading shape. The package
    // managers have no skeleton: which ones a device has is unknown until its data arrives, and on a device with none
    // the section would flash and go.
    return (
      <SectionStack>
        {TOOL_SECTION_SKELETONS.map(section => (
          <CardSection key={section.id} title={section.title}>
            <LoadingItems count={section.cards.length}>
              {index => (
                <InfoCard data={EMPTY_CARD} skeleton={section.cards[index]} className="h-full" data-loading-item />
              )}
            </LoadingItems>
          </CardSection>
        ))}
      </SectionStack>
    );
  }

  const archived = isArchiveLifecycle(device);
  const agents = combineAgents(device);
  const managers = packageManagerCards(packageManagers);
  const isMac = normalizeOSType(device.osType) === 'MACOS';
  const notEnrolled = mdmGate !== 'on' ? null : isMac ? MAC_OS_MDM_NOTICE : mdm && mdmNotice(mdm);
  if (agents.length === 0 && managers.length === 0) {
    return (
      <TabEmptyState
        icon={<TerminalBrowserIcon />}
        title="No tools found"
        description="Tools installed on this device will appear here."
      />
    );
  }

  const toolSections = TOOL_SECTIONS.map(section => ({
    ...section,
    agents: agents.filter(agent => toolSection(agent.toolType) === section.id),
  })).filter(section => section.agents.length > 0);

  return (
    <SectionStack>
      {toolSections.map(section => (
        <CardSection key={section.id} title={section.title}>
          {section.agents.map((agent, idx) => (
            <InfoCard
              key={`${agent.agentType}-${agent.agentToolId || idx}`}
              data={agentCardData(agent, archived, notEnrolled)}
              className="h-full"
              data-loading-item
            />
          ))}
        </CardSection>
      ))}
      {managers.length > 0 && (
        <CardSection title={PACKAGE_MANAGERS_TITLE}>
          {managers.map(card => (
            <InfoCard
              key={card.type}
              data={packageManagerCardData(card, archived)}
              className="h-full"
              data-loading-item
            />
          ))}
        </CardSection>
      )}
    </SectionStack>
  );
}

/** The tab's sections, one under another, loading and loaded alike. */
function SectionStack({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-[var(--spacing-system-l)]">{children}</div>;
}

/** A section heading and the grid its cards sit in, loading and loaded alike. */
function CardSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-[var(--spacing-system-xxs)]">
      <h3 className="uppercase text-ods-text-secondary text-h5">{title}</h3>
      <div className="grid grid-cols-1 items-stretch gap-[var(--spacing-system-l)] content-md:grid-cols-2 content-lg:grid-cols-3">
        {children}
      </div>
    </section>
  );
}
