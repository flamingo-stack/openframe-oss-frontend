/**
 * What every card on the device's Tools tab shares: its row labels and the two ways it states a status.
 */

/**
 * The labels of a tool card's rows: static copy, read by the loaded card and by its loading form. The first row is
 * "Tool", not "Agent": "agent" now reads as an AI agent (CU-17tkuw6ax7k).
 */
export const TOOL_ROW_LABELS = {
  tool: 'Tool',
  status: 'Status',
  lastSeen: 'Last Seen',
  id: 'ID',
  version: 'Version',
  updated: 'Updated',
} as const;

/**
 * An agent's status as its tag: the tool connection's own display status (online / offline / pending, or
 * not-supported when the device's OS is below the agent's minimum), not the device's lifecycle, so it has its own
 * mapper rather than the device's.
 */
export function getAgentStatusTag(status: string | null | undefined): {
  label: string;
  variant: 'success' | 'error' | 'warning' | 'grey';
} {
  const value = (status ?? 'offline').toLowerCase();
  if (value === 'online') return { label: 'ONLINE', variant: 'success' };
  if (value === 'offline') return { label: 'OFFLINE', variant: 'error' };
  if (value === 'pending') return { label: 'PENDING', variant: 'warning' };
  if (value === 'not-supported') return { label: 'NOT SUPPORTED', variant: 'error' };
  return { label: value.toUpperCase(), variant: 'grey' };
}

export const INSTALLED_STATUS_LABEL = 'Installed';

/**
 * The status of a tool that is installed but not constantly connected (OpenFrame Client and Chat, Osquery, the
 * package managers): plain text in the labels' grey (Figma), not a tag, since there is no live state to watch.
 */
export function InstalledStatus() {
  return <span className="text-ods-text-secondary">{INSTALLED_STATUS_LABEL}</span>;
}
