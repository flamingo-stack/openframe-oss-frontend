'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  ShieldIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  LeaderRow,
  type LeaderRowValueTone,
  LoadingWhen,
  TruncateText,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';
import { MdmStatus } from '@/generated/schema-enums';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDateTime } from '@/lib/format-date';
import { type MdmDiskEncryptionCard, useDiskEncryptionCard } from '../../mdm/hooks/use-disk-encryption-card';
import type { MdmMenuSource } from '../../mdm/utils/mdm-presentation';
import type { Device } from '../../types/device.types';
import { getUnsupportedTool } from '../../utils/tool-connection-status';
import { TabAdminOnlyEmptyState } from './tab-admin-only-empty-state';
import { TabDeployingEmptyState, TabEmptyState } from './tab-empty-state';
import { TabUnsupportedEmptyState } from './tab-unsupported-empty-state';

interface SecurityTabProps {
  device: Device | null;
  /** A Windows PC's MDM state as the page reads it; null off Windows, not read yet or with Windows MDM off. */
  mdm?: MdmMenuSource | null;
}

/**
 * Status of a single posture row. Drives the value color and the trailing icon,
 * matching the Security design (green check = good, red/amber alert = attention).
 */
type SecurityStatus = 'success' | 'error' | 'warning' | 'neutral';

interface SecurityRow {
  label: string;
  /** Text, or the action the value is (the recovery key's Show). */
  value: ReactNode;
  /** Defaults to `neutral` (white value, no trailing icon). */
  status?: SecurityStatus;
}

interface SecurityCard {
  title?: string;
  description?: string;
  rows: SecurityRow[];
}

interface SecuritySection {
  id: string;
  title: string;
  alert?: ReactNode;
  /** Drawn in the loading form: its values are still read. */
  loading?: boolean;
  cards: SecurityCard[];
}

/**
 * The tab's static copy: section headings, card titles and row labels. ONE table, read by `buildSections` (the loaded
 * tab) and by `LOADING_SECTIONS` (its loading form), so the two cannot disagree.
 */
const SECTION = {
  encryption: { id: 'encryption', title: 'Encryption' },
  agents: { id: 'agents', title: 'Security Agents' },
  posture: { id: 'posture', title: 'Posture' },
} as const;

const ROW = {
  diskEncryption: 'Disk Encryption',
  version: 'Version',
  lastSeen: 'Last Seen',
  status: 'Status',
  failingPolicies: 'Failing Policies',
  totalIssues: 'Total Issues',
} as const;

const CARD_TITLE = { diskEncryption: 'Disk Encryption', policyCompliance: 'Policy Compliance' } as const;

/** Each security agent's card: its title (the agent's name) and its rows, in the order the section shows them. */
const AGENT_CARD = {
  openframe: { title: 'OpenFrame Agent', rows: [ROW.version, ROW.lastSeen] },
  osquery: { title: 'osquery', rows: [ROW.version, ROW.status] },
  orbit: { title: 'Orbit', rows: [ROW.version, ROW.status] },
  fleetDesktop: { title: 'Fleet Desktop', rows: [ROW.version] },
} as const;

/** A row's value tone on the lib's leader row: a neutral value is the primary tone. */
const VALUE_TONE: Record<SecurityStatus, LeaderRowValueTone> = {
  success: 'success',
  error: 'error',
  warning: 'warning',
  neutral: 'primary',
};

const STATUS_ICON: Record<SecurityStatus, ReactNode> = {
  success: <CheckCircleIcon size={16} className="shrink-0 text-ods-success" />,
  error: <AlertTriangleIcon size={16} className="shrink-0 text-ods-error" />,
  warning: <AlertTriangleIcon size={16} className="shrink-0 text-ods-warning" />,
  neutral: null,
};

// One-column grids, not column flexes: they only stack, and nested column flexes cost WebKit a re-measure per level.
const STATUS_CARD_CLASS =
  'grid w-full grid-cols-1 gap-[var(--spacing-system-m)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-m)]';
const STATUS_CARD_ROWS_CLASS = 'grid w-full grid-cols-1 gap-[var(--spacing-system-xs)]';
const SECTION_CLASS = 'flex flex-col gap-[var(--spacing-system-xxs)]';
const SECTION_HEADING_CLASS = 'uppercase text-ods-text-secondary text-h5';

/** One posture row: the lib's leader row. While the device is read its value is empty, so the row draws its label
 *  real and its value as a bar (a loading row states no status, so no status box is drawn). */
function StatusRow({ label, value, status = 'neutral' }: SecurityRow) {
  return (
    <LeaderRow
      data-loading-item
      className="h-6"
      label={label}
      value={value}
      valueTone={VALUE_TONE[status]}
      status={STATUS_ICON[status]}
    />
  );
}

/** Host-local replica of the design's posture card (core `InfoCard` can't color values or add status icons). */
function SecurityStatusCard({ title, description, rows }: SecurityCard) {
  // While the device is read a card whose title is the agent's name draws it as a bar.
  const loading = useLoadingScope();
  return (
    <div data-loading-item className={STATUS_CARD_CLASS}>
      {title ? <TruncateText>{title}</TruncateText> : loading && <TextLineSkeleton type="h4" className="w-32" />}
      {description && <p className="text-ods-text-secondary text-h4">{description}</p>}
      <div className={STATUS_CARD_ROWS_CLASS}>
        {rows.map(row => (
          <StatusRow key={row.label} {...row} />
        ))}
      </div>
    </div>
  );
}

function SecuritySectionBlock({ title, alert, loading = false, cards }: Omit<SecuritySection, 'id'>) {
  return (
    <section className={SECTION_CLASS}>
      <h3 className={SECTION_HEADING_CLASS}>{title}</h3>
      {alert}
      <LoadingWhen loading={loading}>
        <div
          className={cn('grid grid-cols-1 gap-[var(--spacing-system-l)]', cards.length > 1 && 'content-lg:grid-cols-3')}
        >
          {cards.map((card, index) => (
            <SecurityStatusCard key={card.title ?? index} {...card} />
          ))}
        </div>
      </LoadingWhen>
    </section>
  );
}

/** Agent version usable for display — sources report "unknown" (Fleet) or empty strings for missing data. */
function normalizeVersion(version: string | undefined): string | undefined {
  const trimmed = version?.trim();
  return trimmed && trimmed.toLowerCase() !== 'unknown' ? trimmed : undefined;
}

/**
 * Build the posture sections from the data we actually have on the normalized device.
 * Sections with no real data are omitted entirely (no "Unknown/N/A" filler), so the
 * design's Firewall / Defender / per-drive BitLocker / SIP blocks simply don't render
 * until the backend surfaces those osquery tables. A PC wiped through MDM keeps its rows without a reading (Figma
 * 6158:253144): Fleet's last answer is about the Windows the wipe erased.
 */
function buildSections(device: Device, wiped: boolean): SecuritySection[] {
  const sections: SecuritySection[] = [];

  // Encryption — the BitLocker/FileVault analog we can populate (single boolean).
  if (device.disk_encryption_enabled !== undefined) {
    sections.push({
      ...SECTION.encryption,
      cards: [
        {
          title: CARD_TITLE.diskEncryption,
          rows: [
            {
              label: ROW.diskEncryption,
              value: device.disk_encryption_enabled ? 'Encrypted' : 'Not Encrypted',
              status: device.disk_encryption_enabled ? 'success' : 'error',
            },
          ],
        },
      ],
    });
  }

  // Security agents — one card per agent that reports a version.
  // Versions come from the OpenFrame agent registry (installedAgents) first — Fleet's own
  // host fields (orbit_version) report "unknown" for the Flamingo fleetmdm fork agent.
  const agentCards: SecurityCard[] = [];
  const installedVersion = (agentType: string): string | undefined =>
    normalizeVersion(device.installedAgents?.find(agent => agent.agentType === agentType)?.version);
  const openframeVersion = installedVersion('openframe-client') || normalizeVersion(device.agentVersion);
  if (openframeVersion) {
    agentCards.push({
      title: AGENT_CARD.openframe.title,
      rows: [
        { label: ROW.version, value: openframeVersion },
        { label: ROW.lastSeen, value: formatDateTime(device.last_seen) },
      ],
    });
  }
  // Orbit and the osquery it starts do not run on an OS below Fleet's minimum: say so, as the Tools tab does,
  // instead of "Active" for an agent that is installed but never starts there.
  const fleetStatus: SecurityRow = wiped
    ? { label: ROW.status, value: EMPTY_VALUE }
    : getUnsupportedTool(device, 'FLEET_MDM')
      ? { label: ROW.status, value: 'Not supported', status: 'error' }
      : { label: ROW.status, value: 'Active', status: 'success' };
  if (device.osquery_version) {
    agentCards.push({
      title: AGENT_CARD.osquery.title,
      rows: [{ label: ROW.version, value: device.osquery_version }, fleetStatus],
    });
  }
  const orbitVersion = installedVersion('fleetmdm-agent') || normalizeVersion(device.orbit_version);
  if (orbitVersion) {
    agentCards.push({
      title: AGENT_CARD.orbit.title,
      rows: [{ label: ROW.version, value: orbitVersion }, fleetStatus],
    });
  }
  if (device.fleet_desktop_version) {
    agentCards.push({
      title: AGENT_CARD.fleetDesktop.title,
      rows: [{ label: ROW.version, value: device.fleet_desktop_version }],
    });
  }
  if (agentCards.length > 0) {
    sections.push({ ...SECTION.agents, cards: agentCards });
  }

  // Posture — Fleet policy/issue summary (from the host payload `issues`).
  const postureRows: SecurityRow[] = [];
  const countRow = (label: string, count: number, found: SecurityStatus): SecurityRow =>
    wiped ? { label, value: EMPTY_VALUE } : { label, value: String(count), status: count > 0 ? found : 'success' };
  if (device.failingPoliciesCount !== undefined) {
    postureRows.push(countRow(ROW.failingPolicies, device.failingPoliciesCount, 'error'));
  }
  if (device.totalIssuesCount !== undefined) {
    postureRows.push(countRow(ROW.totalIssues, device.totalIssuesCount, 'warning'));
  }
  if (postureRows.length > 0) {
    sections.push({
      ...SECTION.posture,
      cards: [{ title: CARD_TITLE.policyCompliance, rows: postureRows }],
    });
  }

  return sections;
}

/** The encryption section from Windows MDM's card, first, in place of the device's own encryption row. */
function withMdmEncryption(sections: SecuritySection[], card: MdmDiskEncryptionCard | null): SecuritySection[] {
  if (!card) return sections;
  const { loading, alert, description, rows } = card;
  const encryption = {
    ...SECTION.encryption,
    loading,
    alert,
    cards: [{ title: CARD_TITLE.diskEncryption, description, rows: [...rows] }],
  };
  return [encryption, ...sections.filter(({ id }) => id !== SECTION.encryption.id)];
}

/** A loading card's rows: the labels real, every value a bar. */
function loadingRows(labels: readonly string[]): SecurityRow[] {
  return labels.map(label => ({ label, value: '' }));
}

/**
 * The sections `buildSections` draws for a typical device, drawn while the device is read, from the same copy table:
 * the static headings, card titles and row labels real; an agent card's title (the agent's name, which agents a
 * device reports is read) and every value a bar. A typical Fleet host reports every agent (Fleet Desktop ships with
 * Orbit).
 */
const LOADING_SECTIONS: SecuritySection[] = [
  { ...SECTION.encryption, cards: [{ title: CARD_TITLE.diskEncryption, rows: loadingRows([ROW.diskEncryption]) }] },
  { ...SECTION.agents, cards: Object.values(AGENT_CARD).map(card => ({ rows: loadingRows(card.rows) })) },
  {
    ...SECTION.posture,
    cards: [{ title: CARD_TITLE.policyCompliance, rows: loadingRows([ROW.failingPolicies, ROW.totalIssues]) }],
  },
];

export function SecurityTab({ device, mdm = null }: SecurityTabProps) {
  const loading = useLoadingScope();
  const mdmEncryption = useDiskEncryptionCard(device);

  if (!loading && !device) {
    return (
      <TabEmptyState
        icon={<ShieldIcon />}
        title="No security data found"
        description="Security details for this device will appear here."
      />
    );
  }

  const sections = device
    ? withMdmEncryption(buildSections(device, mdm?.status === MdmStatus.WIPED), mdmEncryption.card)
    : LOADING_SECTIONS;

  if (!loading && sections.length === 0) {
    if (device?.sources?.fleet === 'skipped-no-access') {
      return <TabAdminOnlyEmptyState icon={<ShieldIcon />} />;
    }
    if (device?.sources?.fleet === 'skipped-unsupported') {
      return <TabUnsupportedEmptyState icon={<ShieldIcon />} />;
    }
    if (device?.sources?.fleet === 'skipped-pending') {
      return <TabDeployingEmptyState icon={<ShieldIcon />} section="Security" />;
    }
    return (
      <TabEmptyState
        icon={<ShieldIcon />}
        title="No security data found"
        description="Security details for this device will appear here."
      />
    );
  }

  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]">
      {sections.map(({ id, ...section }) => (
        <SecuritySectionBlock key={id} {...section} />
      ))}
      {mdmEncryption.dialogs}
    </div>
  );
}
