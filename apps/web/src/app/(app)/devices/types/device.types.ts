import type { DeviceTag } from '@flamingo-stack/openframe-frontend-core/components/features';
import type { Instant } from '@/lib/graphql-scalars';

/**
 * Unified Device types - Single source of truth
 * All fields at root level, no nesting
 */

/**
 * Unified Software type — one title in the Fleet host payload, as the
 * Fleet-backed Software / Vulnerabilities tabs list it (`software-management` off).
 */
export interface Software {
  id: number;
  name: string;
  version: string;
  source: 'apps' | 'chrome_extensions' | 'vscode_extensions' | 'homebrew_packages' | 'python_packages';
  vendor?: string;
  bundle_identifier?: string;
  vulnerabilities: Vulnerability[];
  installed_paths: string[];
  last_opened_at?: string;
  /** From Fleet `signature_information` — true when the binary carries a code-signing identity. */
  signed?: boolean;
  /** First non-empty `team_identifier` from Fleet `signature_information`. */
  signature_team_id?: string;
  generated_cpe?: string;
  browser?: string;
  extension_id?: string;
}

/**
 * Unified Vulnerability type — one CVE on a `Software` title, from Fleet.
 */
export interface Vulnerability {
  cve: string;
  details_link: string;
  created_at: string;
  // Fleet Premium severity fields — optional (present only on Premium instances).
  cvss_score?: number | null;
  epss_probability?: number | null;
  cisa_known_exploit?: boolean | null;
  cve_published?: string | null;
  resolved_in_version?: string | null;
}

/** A compliance policy evaluated against this specific device (from Fleet MDM). */
export interface DevicePolicy {
  id: number;
  name: string;
  description?: string;
  critical: boolean;
  /** Comma-separated OS platforms the policy targets (e.g. "darwin,windows"). */
  platform?: string;
  /** Pass/fail outcome for this device; empty string when not yet evaluated. */
  response: 'pass' | 'fail' | '';
}

/**
 * Unified Battery type
 */
export interface Battery {
  cycle_count: number;
  health: string; // e.g., "Normal (99%)"
}

/**
 * Unified User type
 */
export interface User {
  username: string;
  uid?: number;
  type?: string;
  groupname?: string;
  shell?: string;
  isLoggedIn?: boolean;
}

/** Host geolocation derived from Fleet's built-in GeoIP (`geolocation`). */
export interface DeviceGeolocation {
  city?: string;
  country?: string;
}

/**
 * Tool Type enum
 */
export type ToolType = 'MESHCENTRAL' | 'FLEET_MDM';

/**
 * Tool Connection type
 */
export interface ToolConnection {
  id: string;
  machineId: string;
  toolType: ToolType;
  agentToolId: string;
  status: string;
  /** ISO date string: Fleet seen_time / MeshCentral last connection — shown under status */
  lastSeen?: string;
  /** Fleet detail_updated_at — when host details were last fetched */
  lastFetched?: string;
  /** Raw JSON string from the tool connection record — parsed by whoever needs it. */
  metadata?: string | null;
  connectedAt?: string;
  disconnectedAt?: string;
  /**
   * FLEET_MDM only — when Fleet's vulnerability matching last completed
   * (instance-level `counts_updated_at`; the same value for every device, and
   * runs hourly). `null` = matching never completed OR the backend could not
   * reach Fleet — both deliberately read as "pending", never as "clean". The
   * per-device meaning comes from comparing it with `software_updated_at`.
   */
  vulnerabilitiesUpdatedAt?: string | null;
}

/**
 * Outcome of the Fleet detail fan-out on the device details page — the tabs use
 * it to tell "still collecting" from "Fleet failed" from "genuinely empty".
 * 'error' covers a failed request AND an ok response without a host (the host
 * was deleted from Fleet) AND a malformed agentToolId.
 */
export interface DeviceDataSources {
  /**
   * 'skipped-unsupported': Fleet does not run on this OS version and has no live connection to read from.
   * 'skipped-no-access': the person's role may not read Fleet (only the Owner and Admins may, until 17tkuw6b737
   * checks the Fleet proxy against permissions), so it was not asked.
   */
  fleet: 'skipped-pending' | 'skipped-disconnected' | 'skipped-unsupported' | 'skipped-no-access' | 'ok' | 'error';
}

/**
 * An integrated agent the device's OS version is below the minimum of (`Machine.unsupportedTools`): the backend
 * neither installs nor keeps it there. `toolType` is a `ToolConnection.toolType` value (FLEET_MDM, …).
 */
export interface UnsupportedTool {
  toolType: string;
  minOsVersion: string;
  osVersion: string;
}

/**
 * Installed Agent type
 */
export interface InstalledAgent {
  id: string;
  machineId: string;
  agentType: string;
  version?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * UNIFIED DEVICE TYPE
 * Single source of truth - all fields at root level, no nesting
 */
export interface Device {
  // Core Identifiers
  id: string;
  machineId: string;
  hostname: string;
  displayName: string;
  /**
   * User-defined nickname — preferred over displayName/hostname when set. A
   * required key (see `DeviceNameSource`): every constructor states it, so a
   * source that forgot to select it fails here instead of rendering the hostname.
   */
  nickname: string | undefined;

  // Hardware - CPU
  cpu_brand?: string;
  cpu_type?: string;
  cpu_subtype?: string;
  cpu_physical_cores?: number;
  cpu_logical_cores?: number;

  // Hardware - Memory
  memory?: number; // bytes
  totalRam?: string; // formatted string (e.g., "16.00 GB")

  // Hardware - Identifiers
  hardware_serial?: string;
  hardware_vendor?: string;
  hardware_model?: string;
  hardware_version?: string;
  serial_number?: string;
  manufacturer?: string;
  model?: string;

  // Storage
  gigs_disk_space_available?: number;
  percent_disk_space_available?: number;
  gigs_total_disk_space?: number;
  disk_encryption_enabled?: boolean;

  // Network
  primary_ip?: string;
  primary_mac?: string;
  public_ip?: string;
  local_ips: string[];
  ip?: string;
  macAddress?: string;

  // System Status
  /** Lifecycle: PENDING, MANAGED (legacy ONLINE / OFFLINE), PENDING_DELETION, ARCHIVED, DELETED. */
  status: string;
  /** ONLINE / OFFLINE right now, apart from the lifecycle; null = never reported (reads as offline). */
  connectivity?: string | null;
  uptime?: number; // seconds
  last_seen?: string;
  lastSeen?: string;
  last_restarted_at?: string;
  last_enrolled_at?: string;
  boot_time?: number;

  // Operating System
  platform?: string;
  platform_like?: string;
  os_version?: string;
  build?: string;
  code_name?: string;
  operating_system?: string;
  osType?: string;
  osVersion?: string;
  osBuild?: string;

  // Software & Versions
  osquery_version?: string;
  orbit_version?: string;
  fleet_desktop_version?: string;
  scripts_enabled?: boolean;
  /**
   * The server's verdict that the OpenFrame client is below the supported version (`Machine.clientOutdated`). The
   * threshold is a server setting: never compare `agentVersion` against a version here.
   */
  clientOutdated?: boolean;
  /**
   * `Machine.mdm.status`, only on a device table's rows while Windows MDM is on (`useRowMdm`): a lock or a wipe draws
   * the lib's mark after the name.
   */
  mdmStatus?: string | null;
  agentVersion?: string;

  // Unified Arrays (NO NESTING)
  /** The Fleet host's inventory — read by the Fleet-backed Software / Vulnerabilities tabs only. */
  software?: Software[];
  batteries?: Battery[];
  users?: User[];
  policies?: DevicePolicy[];

  // Organization
  organizationId?: string;
  organization?: string;
  /** Primary contact of the customer — the CUSTOMER column's second line. */
  organizationEmail?: string;
  organizationImageUrl?: string | null;
  organizationImageHash?: string | null;

  // Directory: the USER and SOURCES columns (`deviceDirectoryFields_machine`)
  directorySources?: readonly string[];
  directoryUserLink?: string;
  directoryUserName?: string | null;
  directoryUserCount?: number;

  // Tags
  tags?: DeviceTag[];

  // Tool Connections
  toolConnections?: ToolConnection[];

  // Installed Agents
  installedAgents?: InstalledAgent[];

  // Misc
  type?: string;
  registeredAt?: string;
  updatedAt?: string;
  osUuid?: string;
  timezone?: string;
  /**
   * Id of the user whose install command enrolled the device. Set only by the
   * details fetch; absent on devices enrolled before the command carried it.
   */
  addedByUserId?: string;

  // Fleet-derived metadata
  software_updated_at?: string; // Fleet software inventory last-scanned timestamp
  /** Per-source fan-out outcome — set only by the details fetch, absent on list rows. */
  sources?: DeviceDataSources;
  /**
   * Agents this device's OS version does not support — set only by the details fetch; empty when the version is
   * unknown, every agent supports it, or the backend does not know the field yet.
   */
  unsupportedTools?: UnsupportedTool[];
  fleetTeamName?: string;
  fleetTeamId?: number | null;
  fleetLabels?: string[];
  failingPoliciesCount?: number;
  totalIssuesCount?: number;
  geolocation?: DeviceGeolocation;
  /** End-user emails from Fleet `end_users` (Chrome profiles / IdP). */
  endUserEmails?: string[];
  /** The viewer's unread notifications about the device. Set only on the scrolled list's rows, which select it. */
  unreadNotificationCount?: number;

  // Reference IDs (NOT nested data)
  fleetId?: number;
  agent_id?: string; // Alias for device/agent id

  // Legacy fields for backward compatibility
  serialNumber?: string; // Alias for serial_number
  description?: string; // Device description
  plat?: string; // Platform (for scripts modal)
  logged_in_username?: string; // Currently logged in user
  logged_username?: string; // Alias for logged_in_username
  make_model?: string; // Make and model combined
  version?: string; // Agent version (alias)
}

export interface GraphQlResponse<T> {
  data?: T;
  errors?: Array<{
    message: string;
    extensions?: unknown;
  }>;
}

/**
 * A partial `Device` that still names itself — a log row's device, a card fed from
 * another entity. `Partial` alone would make `nickname` optional again and reopen
 * the silent hostname fallback `DeviceNameSource` closes.
 */
export type PartialNamedDevice = Partial<Device> & Pick<Device, 'nickname'>;

export type DeviceGraphQlNode = {
  id: string;
  machineId: string;
  hostname: string;
  displayName?: string;
  nickname: string | null;
  ip?: string;
  macAddress?: string;
  osUuid?: string;
  /** The server's outdated-client verdict (`Machine.clientOutdated`). */
  clientOutdated?: boolean;
  agentVersion?: string;
  status: string;
  connectivity?: string | null;
  lastSeen?: string;
  organization?: {
    id: string;
    organizationId: string;
    name: string;
    contactInformation?: {
      contacts?: Array<{ email?: string }>;
    };
    image?: {
      imageUrl: string;
      hash?: string;
    };
  };
  serialNumber?: string;
  manufacturer?: string;
  model?: string;
  type?: string;
  osType?: string;
  osVersion?: string;
  osBuild?: string;
  timezone?: string;
  registeredAt?: string;
  updatedAt?: string;
  /** Id of the user whose install command enrolled the device; null on devices enrolled without one. */
  userId?: string | null;
  // Mirrors the GraphQL `MachineTag` node: `id` is the assignment's (one per
  // device and tag), the definition sits under `tag`, `values` and `taggedAt`
  // are this device's. The transform turns it into a `DeviceTag` keyed by
  // `tag.id`.
  tagAssignments?: Array<{
    id: string;
    values: string[];
    taggedAt?: Instant | null;
    tag: {
      id: string;
      key: string;
      description?: string | null;
      color?: string | null;
    };
  }>;
  toolConnections?: ToolConnection[];
  installedAgents?: InstalledAgent[];
};
