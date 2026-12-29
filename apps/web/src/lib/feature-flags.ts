import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { isSaasTenantMode } from './app-mode';

export const INCIDENT_INSURANCE_PDF_FLAG = 'incident-insurance-pdf';
export const INCIDENT_GROUPS_FLAG = 'incident-groups';
export const INCIDENT_CUSTOMER_EMAIL_FLAG = 'incident-customer-email';
export const INCIDENT_AFFECTED_FLAG = 'incident-affected';
export const INCIDENT_SOURCE_FLAG = 'incident-source';

/**
 * Server-known flag names. Must be passed to `feFeatureFlags(names: ...)`;
 * the backend only returns flags that are explicitly requested.
 */
export const FEATURE_FLAG_NAMES = [
  'billings',
  'debug-nats-chunks',
  // The "Timezone" control on the script-schedule form (SERVER vs DEVICE_LOCAL
  // `timeReference`). UI only: a schedule that already carries DEVICE_LOCAL
  // still reads and saves as one with the flag off, the picker is simply absent.
  'script-schedule-device-time',
  'cancel-subscription',
  // Starting a paid subscription: the Activate Subscription button and the paywall checkout.
  'billing-activation',
  // The billing country before Stripe Checkout (CU-17tkuw6b308): the field
  // beside "Proceed to Payment", required there, sent as
  // `CheckoutInput.billingCountry`. Needs saas-tenant 1.7.93 or later, which
  // has the field: an older one rejects the whole input. Off = the checkout
  // as before, no field and nothing sent. On for dev / qa, absent elsewhere,
  // which reads as off.
  'billing-country-step',
  // Billing runs on the live Stripe account: hides the "Test mode" banner on
  // Settings → Billing & Usage. Absent = the sandbox, banner shown.
  'billing-live-mode',
  // More actions → Customer Portal on Settings → Billing & Usage: the
  // Stripe-hosted portal (billing address, tax IDs, payment methods, invoice
  // history). On for dev / qa, absent elsewhere, which reads as off.
  'customer-portal',
  'test-clock',
  // MeshCentral attended remote access: the approval-gated connect flow and
  // the remote access policy UI, both on the real API. Off = the legacy
  // auto-start tunnel behavior, no policy UI.
  'remote-access-approval',
  // The session recordings surfaces (the device's Remote Sessions tab and the
  // recording page), on top of `remote-access-approval`. On for dev / qa,
  // absent elsewhere until the recordings storage ships there.
  'session-recordings',
  // TEMPORARY - remove once recordings storage runs on every environment. Shows
  // the recording player's local .mcrec loader (`?dev=1`). On for dev / qa.
  'remote-access-mock-tools',
  // The next remote access cut (v2): surfaces built ahead of their backend
  // that must stay hidden when v1 (`remote-access-approval`) reaches every
  // environment. On for dev / qa, absent elsewhere. Today: the "Remote Access
  // Permission" selector on the New Device page.
  'remote-access-v2',
  // Watch live: following another technician's running session view-only (the
  // LIVE row, the live session page, viewers in the Remote Control header), on
  // top of `session-recordings`. The backend reads the same key. On for dev /
  // qa, absent elsewhere, which reads as off.
  'remote-session-watch',
  // The Incidents module (`/incidents`) over saas-api's `insights` API.
  'insights',
  // Incident Details: the Cyber Insurance report (⋯ menu) and the What Was Done
  // tab. Both read saas-api endpoints that ship with saas-tenant #5037 (audit
  // action from oss-lib #3472); the backend reads the same key.
  INCIDENT_INSURANCE_PDF_FLAG,
  // Grouped incidents (Mingo Live Analyzer): an incident is one problem at one customer (`InsightGroup`), its
  // devices the findings folded into it. The list, the details page, the device page and Incident Settings read
  // the group API (`insightGroups`, `insightGroup`, the group mutations, `incidentSettings`). Turn it on only where
  // the backend groups findings (`openframe.insight.grouping.enabled`): elsewhere no group exists. Off = the
  // per-finding screens as before, and no group operation is sent. A link to a finding opens its group while on.
  INCIDENT_GROUPS_FLAG,
  // Email Customer on a grouped incident's page (⋯ menu, CU-17tkuw6fwgt): a technician emails the customer's contacts
  // from a support mailbox, with a draft written from the saved Mingo summary, and What Was Done says how it ended.
  // saas-api serves `outboundEmailOptions`, `incidentCustomerEmailDraft` and `sendIncidentCustomerEmail` only where
  // both incident grouping and `openframe.features.email-to-ticket.enabled` are on, so the item also needs
  // `incident-groups` and `email-to-ticket`. Absent everywhere today, which reads as off: no item, nothing sent.
  INCIDENT_CUSTOMER_EMAIL_FLAG,
  // What a grouped incident affects (CU-17tkuw6ggcx), on top of `incident-groups`: the list's Affected column names the
  // first entity with its type icon and "+N", its funnel picks the type and the customer, it sorts by the count, the list
  // has a search, and the Affected tab names each finding's entity. saas-api serves `InsightGroup.firstAffected`,
  // `affectedCount`, `Insight.affected`, the `search` argument, `affectedTypes` and `AFFECTED_COUNT` from
  // openframe-saas-tenant #5179 on: an older one refuses the whole list or tab, so those are asked for in operations of
  // their own, sent only while this is on. Off = the list and the tab as before. Absent everywhere until that backend is
  // deployed, which reads as off.
  INCIDENT_AFFECTED_FLAG,
  // What opened a grouped incident (CU-17tkuw6h6hq), on top of `incident-affected`: the list's Source column and its
  // funnel, and the Source on the incident's page. saas-api serves `InsightGroup.source` and `sources` from
  // openframe-saas-tenant #5224 on (1.7.204): an older one refuses the whole list or page, so they are asked for in
  // operations of their own, sent only while this is on. Off = the list and the page as before. Absent = off.
  INCIDENT_SOURCE_FLAG,
  // New Device's "Installer File" method (CU-17tkuw6ddrx), SaaS tenants only: download a per-customer installer, send
  // the client a link to the public `/install/?token=` page, revoke a customer's files. saas-api serves the
  // `/api/installer/*` endpoints only where `openframe.installer.file.url-template` is set (dev and qa today);
  // elsewhere every one of them is a 404. Off = the method is not offered and nothing is sent.
  'installer-file',
  // TEMPORARY - remove once Send to Client is back everywhere. "Send to Client" on that panel, on top of
  // `installer-file`: a link to the installer, emailed or copied. Off = Download Installer and Revoke All Files only, and
  // no Installer File in the mobile app, which cannot download one. The public `/install` page ignores it: links already
  // sent keep working. The email leaves from the MSP's own Email to Ticket mailbox through the ai-agent's
  // `sendInstallerLink` (openframe-saas-tenant #5305): on only where that backend runs, an older one refuses every Send.
  // Absent everywhere today, which reads as off.
  'installer-file-send-to-client',
  'insight-check-settings',
  'windows-mdm-profiles',
  // Cloud Tenant Management (`/cloud-tenant-management/*`, the sidebar's
  // "Integrations" item): connects Microsoft 365 / Google Workspace directories
  // over the directory API. Registered on dev and qa; absent elsewhere, which
  // reads as off.
  'tenant-management',
  // Tenant Management Phase 2 on top of `tenant-management`: several customers
  // per directory by attribution rules, the Users and Groups pages and tabs, the
  // device Directory tab and USER / SOURCES columns, tenant licences, pause and
  // disconnect. The backend reads the same key and serves the phase-2 schema only
  // while it is on, so off renders main's screens over main's operations (the
  // `v1/` copies). Never set it through the per-tenant override: the frontend
  // would turn on against a backend that is off. On for dev / qa, absent
  // elsewhere, which reads as off.
  'tenant-management-v2',
  // The Software module (`/software/*`: the inventory, its vulnerabilities,
  // install / update runs) and its two Mingo context kinds (SOFTWARE and
  // VULNERABILITY). Off = no sidebar entry, every `/software` route 404s, the
  // picker offers neither kind; a mention already in a chat still renders.
  // Also which list a device's Software / Vulnerabilities tabs draw: the
  // module's tables over `deviceSoftware` / `deviceVulnerabilities` when on,
  // the Fleet host payload when off (`devices/components/tabs/software-tab.tsx`).
  'software-management',
  // "Update Settings" on Update Software (what happens where the app is running,
  // and Auto-update), sent as `updateSettings` + `autoUpdate`. Needs a backend
  // with that input (openframe-oss-lib #2849): an older one rejects the unknown
  // fields. Off = the form as before, the submit sends neither. On for dev / qa,
  // absent elsewhere, which reads as off.
  'software-update-settings',
  // Wait & notify, its deadline and the countdowns in those "Update Settings":
  // they need the device to notify the user, which the client cannot do yet.
  // Off = Force Update alone, and a Wait & notify is submitted as Force Update.
  // Absent everywhere until the notifications ship, which reads as off.
  'software-update-notifications',
  // Adopt (`/software/adopt`): reinstalling a title installed by hand through a
  // package manager, the "installed manually" banner, the adoption chips on a
  // title's devices and the All Software Adoption column. Off = none of it, and
  // no query asks for an adoption field, which a backend before oss-lib #3102
  // rejects. On for dev / qa, absent elsewhere, which reads as off.
  'software-adopt',
  // OS patching (Software → OS & Updates): the Windows updates and versions of the fleet, the auto-update policies
  // and their settings, and the Windows Update sections of a device's OS tab, over the os-update API of oss-lib
  // (`osUpdates`, `osUpdatePolicies`, `deviceOsState`, …). Off = no OS & Updates tab, every `/software/os` route
  // 404s, the device's OS tab as before, and no os-update operation is sent. On for dev / qa, absent elsewhere,
  // which reads as off.
  'os-patching',
  // "Compact chat memory" under the Mingo composer: summarizes a dialog's AI
  // context on demand. Off = the action is absent; auto-compaction is
  // unaffected either way.
  'mingo-compact-memory',
  // The Usage panel behind the Mingo composer's token counter: the company's
  // tokens and this chat's context. The backend reads the same key. Off = the
  // counter keeps its hover card. On for dev / qa, false elsewhere.
  'mingo-chat-usage',
  // File attachments in the Mingo composer and thread: "Upload File" in the
  // `+` menu, drag-and-drop, paste, the attachment tray and the files on sent
  // messages. Off = the composer and the thread as before, and no chat query
  // asks for an attachment field the backend may not have yet. On for dev /
  // qa, absent elsewhere, which reads as off.
  'mingo-chat-attachments',
  // Mingo's AI playbooks (CU-17tkuw6dcd9): a message says which playbook it starts. Off = the field is left out, because a
  // backend without it refuses the whole message; the agent still reads a typed command. A form's answers are sent either
  // way: only a backend that takes them asks with a form.
  // On for dev, absent elsewhere, which reads as off.
  'mingo-playbooks',
  // Per-chat model in Mingo: picked in the chat's and the composer's ⋯ menus, the
  // footer name only shows it, and AI Settings stops offering the Mingo model.
  // Off = one model for every chat, chosen in AI Settings. Needs saas-tenant #4610.
  'ai-mingo-chat-model-selection',
  // Mingo Memory (CU-17tkuw63g36): Mingo › Memory (`/mingo/memory`, the Memory entry of the navigation), the customer
  // page's Memory tab and Manage Memory in the chat's ⋯ menu, over the ai-agent's managed-memory API. The backend reads
  // the same key (`ai.conversation-memory-management.enabled`) and answers an empty list and refused writes while it is
  // off. Off = none of it: no entry, no tab, and `/mingo/memory` is not found. Absent everywhere until the backend
  // change set ships, which reads as off.
  'ai-mingo-conversation-memory-management',
  // AI-first onboarding: the full-screen `/setup` wizard in place of the
  // dashboard's Initial Setup card, and the Getting Started tour in Mingo (the
  // block above the docked composer, in the tour's conversation) in place of
  // `/onboarding`. The tour needs Mingo, so an OSS tenant gets the wizard alone.
  // Off = the old flow on an OSS tenant (the card, the page, the sidebar entry,
  // the coach marks) and no onboarding at all in the Mingo-first shell.
  'onboarding-v2',
  // Tester shortcut over the onboarding above: "Skip onboarding (dev)" in the
  // `/setup` wizard and the Mingo chat menu, plus "Reset Initial Setup (dev)".
  // Pairs with the backend switch that puts `skipOnboarding` /
  // `resetTenantOnboarding` into the schema; both exist on dev / qa only, so
  // the flag is absent elsewhere, which reads as off.
  'onboarding-skip',
  // "Show All Customers" on Settings → Troubleshooting, over
  // `deviceLogs(organizationIds:)`. The API only matches lines from agents that
  // report their customer, so the control stays hidden until the agents do. On
  // for dev / qa, absent elsewhere, which reads as off.
  'device-logs-customer-filter',
  // The new data table (the design system's grid: one bordered block of 48px
  // one-line rows) on every screen that draws a table, in place of card rows.
  // Screens move to it in separate changes, and customers get them all at once:
  // each screen reads this one flag (`useTableGridGate`). Off = card rows, as
  // before. On for dev / qa; absent elsewhere until every table has moved, which
  // reads as off.
  'data-table-grid',
  // The audit log (CU-17tkuw6bpd7): the Logs page's Audit log tab and the audit
  // event page (`/logs-page/audit-event`), over `auditEvents` / `auditEvent` /
  // `auditEventFilters`. The backend serves those only where its audit switches
  // are on (`openframe.audit.enabled`, `pinot.tables.audit-events.name`), and the
  // list is grid-only, so `useAuditLogGate` also needs a saas tenant and
  // `data-table-grid`. Off = Logs as before and the event page is not found. On
  // for dev / qa, absent elsewhere, which reads as off.
  'audit-log',
  // The device status split (CU-86akb8vvf): the lifecycle tag (MANAGED,
  // PENDING, ...) and the connectivity icon in every device view, with a
  // Connectivity group in the STATUS funnel. Off = the look from before, one
  // ONLINE / OFFLINE / PENDING tag and the device type icon
  // (`DeviceStatusDisplay` 'legacy'). Only the look: either way online comes
  // from `connectivity` and the queries send what the backend accepts, so it
  // works with the backend's own switch
  // (`openframe.features.devices.managed-status.enabled`) on or off. On for
  // dev / qa, absent elsewhere, which reads as off.
  'device-managed-status',
  // Windows MDM (CU-17tkuw61aaw): a device's MDM status, banners and tab, Lock, How to Unlock, Wipe, the recovery key
  // and disk encryption. Configuration profiles have their own flag (`windows-mdm-profiles`). Every MDM selection is an
  // operation of its own behind this flag: a backend whose schema lacks an MDM field fails the whole operation, a
  // non-null MDM root or mutation whose resolver does not run nulls the whole answer, and until the `Machine.mdm`
  // resolver runs, `mdm` comes back null. Turn it on only where all of them resolve (`Machine.mdm`,
  // `windowsDiskEncryption`, `updateWindowsDiskEncryption`, `lockWindowsDevice`, `revealRecoveryKey`,
  // `wipeWindowsDevice`) on the Windows MDM infrastructure, with Fleet 0.4.34 or later for Wipe on Fleet Free. SaaS
  // only (`useWindowsMdmGate`): an OSS tenant has no MDM schema. Absent everywhere today, which reads as off.
  'windows-mdm',
  // The dashboard's GraphQL (`/api/graphql` and `/chat/graphql`, Relay and raw
  // POST) goes through the federation router at `/api/router/graphql`
  // (`graphql-router.ts`). On where the router runs (dev), absent elsewhere,
  // which reads as off: the router path fails there.
  'graphql-router',
  // Email to ticket (Settings → Email to ticket): the support mailboxes whose forwarded mail becomes tickets, over the
  // mailbox API that the backend serves only under its own `openframe.features.email-to-ticket.enabled`. Off = no
  // Settings card and every `/settings/email-to-ticket` route 404s. Turn it on only where that backend flag is on: the
  // frontend would otherwise ask for a schema that is not there.
  'email-to-ticket',
  // Ticket types (CU-17tkuw6fcge): the Type column and its funnel on a customer's Tickets tab, over `Ticket.type` and
  // `TicketFilterInput.types`. Needs a saas-ai-agent with both (openframe-saas-tenant #5081, 1.7.162 or later): an
  // older one refuses the whole tickets query. On only where incident grouping is on (dev, and qa through the release
  // copy), since elsewhere every ticket is a Support Request; absent elsewhere, which reads as off. Off = the tab as
  // before, and neither field is sent.
  'ticket-types',
  // Client identity, phase 1 (CU-17tkuw6e7up, CONTRACT.md 0.12 §7): the Users page, a customer's Users tab and the
  // user page read profiles (`profiles`, `profileFilters`, `profile`, `leftOutAccounts`) in place of `directoryUsers`.
  // The dashboard flag only: the backend serves those operations under its own flag (`client-identity` until
  // openframe-saas-tenant #5023, `openframe.features.client-identity.enabled` after it), so turn this on only where the
  // backend's is on. Needs Tenant Management Phase 2 too (`useClientIdentityGate`). Off = the Users pages of Tenant
  // Management, and no identity operation is sent. On for the feature environment of saas-tenant #5017; absent
  // elsewhere, which reads as off.
  'client-identity',
  // Roles and permissions (RBAC, CU-17tkuw6b73x): the UI hides what a person may not see and disables what they may not
  // change, from `/me` `permissions` (`usePermissionGate`); the Roles page, the default access card and the invite's
  // role picker. The backend reads this same flag: it is `/me` `features.roles`, and lets roles below Admin be assigned.
  // It does not look at `openframe.access.mode`, so turn it on only where every service runs `enforce`: before that,
  // the gateway refuses everyone below Admin. Absent everywhere until then, which reads as off. It also needs a
  // saas-ai-agent that filters tickets by `TicketFilterInput.unassigned` (openframe-saas-tenant #5410): without View on
  // Users and roles the tickets' Assignee filter offers "Unassigned", and an older one refuses the request.
  'roles',
  // The customer scope on top of `roles`: "for your customers" empty states, not-found outside the person's customers,
  // Monitoring hidden for a scoped person. Read from the flags only (`/me` carries no scope switch), and only with
  // `roles` on (`useCustomerScopeGate`). Absent everywhere, which reads as off.
  'roles-customer-scope',
  // Settings → Branding (CU-17tkuw6c9qe): the product name, color and icons the Fae desktop app shows instead of
  // OpenFrame's. Needs a saas-ai-agent with `branding` (openframe-saas-tenant #5137). Off = no Settings card and
  // `/settings/branding` 404s; a brand already saved stays on the devices, so clear it before turning this off. Absent
  // on stage / prod until Fae's clean-up of old Windows notifications is released there.
  'branding-settings',
  // OpenSec in the app (CU-17tkuw6grp2): the security stories and the CVE pages in the Help Center
  // (`/help-center/stories*`), read from the content hub like the releases. Off = no Help Center card, those routes are
  // not found, a story cited in a chat opens on its own site, and a vulnerability's "More Details" opens NVD. On for
  // dev / qa, absent elsewhere until OpenSec is announced, which reads as off.
  'opensec',
  'webhooks-settings',
] as const;

export type FeatureFlagName = (typeof FEATURE_FLAG_NAMES)[number];

/**
 * A flag read that keeps "not answered yet" distinct from "off".
 *
 * Declared here rather than beside `useFeatureFlagGate` so non-React modules
 * (the navigation config) can be typed by it without importing a client hook.
 * See `use-feature-flag.ts` for why the distinction is load-bearing.
 */
export type FeatureFlagGate = 'loading' | 'on' | 'off';

/**
 * Which of two forms a gate that picks between them draws: the new one (`true`) or the one before it. An answered gate
 * says so itself. Before the answer the form is drawn in a loading scope, and this names it: the new one on SaaS, where
 * every environment has the flag on, the old one on a self-hosted tenant, which has none. So the loading form is the one
 * the loaded page keeps.
 *
 * Only for a flag that is on in every SaaS environment (`data-table-grid`, `tenant-management-v2`,
 * `device-managed-status`, `remote-access-approval`, `remote-access-v2`, `email-to-ticket`, `software-update-settings`,
 * `script-schedule-device-time`; `configs/<env>/application.yml` of openframe-saas-tenant). For a flag that differs between them it would draw the wrong form somewhere: draw what both
 * forms share, and keep a gated tab only for a link to it. It picks a drawing, never a request: nothing is asked for
 * before the answer.
 */
export function drawsNewForm(gate: FeatureFlagGate): boolean {
  return gate === 'on' || (gate === 'loading' && isSaasTenantMode());
}

/**
 * Read a feature flag value from the server-loaded store,
 * falling back to the env-var default if the store hasn't loaded
 * or doesn't contain the flag.
 */
function getFlagValue(flagName: string, envFallback: () => boolean): boolean {
  const store = useFeatureFlagsStore.getState();
  if (store.isLoaded && flagName in store.flags) {
    return store.flags[flagName];
  }
  return envFallback();
}

/**
 * How long a read waits for the flags before it goes on with their defaults. Well under the chat engine's 30 s wait for a
 * dialog's first page: a slow or failing flags call (two 30 s attempts) must not fail the page that waits on it.
 */
export const FEATURE_FLAGS_WAIT_MS = 5_000;

/**
 * Whether the server has answered the flags (or terminally failed): `useFeatureFlagsReady` outside React, for a read
 * where "not answered yet" must not pass for off.
 */
export function featureFlagsAnswered(): boolean {
  return useFeatureFlagsStore.getState().isLoaded;
}

/**
 * Resolves once the server has answered the flags (or terminally failed), or after `timeoutMs`: for a read that must ask
 * for a flag-gated field from its first request, where the env fallback is only the last resort.
 */
export function waitForFeatureFlags(timeoutMs = FEATURE_FLAGS_WAIT_MS): Promise<void> {
  if (featureFlagsAnswered()) return Promise.resolve();
  return new Promise(resolve => {
    const unsubscribe = useFeatureFlagsStore.subscribe(state => {
      if (state.isLoaded) finish();
    });
    const timer = setTimeout(finish, timeoutMs);
    function finish() {
      clearTimeout(timer);
      unsubscribe();
      resolve();
    }
  });
}

/** localStorage key that turns the chunk-stream console log on for THIS browser. */
export const DEBUG_NATS_CHUNKS_KEY = 'debug-nats-chunks';

/**
 * Client-side override for the chunk debug log — the ONE flag a local value may
 * win over the server on.
 *
 * Every product flag reads server-first on purpose: a client that could force a
 * feature on would render UI the tenant is not entitled to. This one renders
 * nothing — it only writes to the console — and the case it exists for is
 * exactly the one the server cannot serve: a developer running against a shared
 * backend whose tenant has the flag OFF, who would otherwise have to flip a flag
 * for every user of that tenant just to read their own stream.
 *
 * Enable with `localStorage.setItem('debug-nats-chunks', 'true')`, disable by
 * removing the key. Wrapped because Safari's private mode throws on access.
 */
function isDebugChunkLogForced(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(DEBUG_NATS_CHUNKS_KEY) === 'true';
  } catch {
    return false;
  }
}

/**
 * Feature flags management
 * Server-loaded via feFeatureFlags GraphQL query with env-var fallbacks
 */
export const featureFlags = {
  windowsMdmProfiles: {
    enabled(): boolean {
      return getFlagValue('windows-mdm-profiles', () => false);
    },
  },
  /** The new data table. Gating goes through `useTableGridGate`; this accessor is for imperative reads. */
  dataTableGrid: {
    enabled(): boolean {
      return getFlagValue('data-table-grid', () => false);
    },
  },
  /** The audit log. Gating goes through `useAuditLogGate`; this accessor is for imperative reads. */
  auditLog: {
    enabled(): boolean {
      return getFlagValue('audit-log', () => false);
    },
  },

  /**
   * Roles (RBAC), the flag alone: `permissionAllowed` adds what `/me` says. Components use `useRolesGate`. Off opens
   * every permission, so read it with `featureFlagsAnswered`.
   */
  roles: {
    enabled(): boolean {
      return getFlagValue('roles', () => false);
    },
  },
  subscription: {
    enabled(): boolean {
      return getFlagValue('billings', () => false);
    },
  },
  debugNatsChunks: {
    enabled(): boolean {
      // Local override FIRST — see `isDebugChunkLogForced`: a server value of
      // `false` must not silence a log the developer switched on for their own
      // browser, which a plain `envFallback` could not express.
      return isDebugChunkLogForced() || getFlagValue(DEBUG_NATS_CHUNKS_KEY, () => false);
    },
  },
  cancelSubscription: {
    enabled(): boolean {
      return getFlagValue('cancel-subscription', () => false);
    },
  },
  /** Mingo chat files: each history page asks for the messages' files only while it is on. */
  mingoChatAttachments: {
    enabled(): boolean {
      return getFlagValue('mingo-chat-attachments', () => false);
    },
  },
  /** Mingo's playbooks: a message that answers no form names the playbook it starts only while it is on. */
  mingoPlaybooks: {
    enabled(): boolean {
      return getFlagValue('mingo-playbooks', () => false);
    },
  },
  /** Mingo Memory: each history page asks for the rules an answer followed only while it is on. */
  mingoMemory: {
    enabled(): boolean {
      return getFlagValue('ai-mingo-conversation-memory-management', () => false);
    },
  },
  /**
   * Dev/stage-only Stripe test-clock panel on Settings → Billing. Server-driven via
   * `feFeatureFlags` (`test-clock`), which the BE keeps in sync with the same
   * `openframe.billing.test-clock.enabled` switch that shapes the schema — so FE
   * visibility can't drift from field availability. Defaults off when unset.
   */
  testClock: {
    enabled(): boolean {
      return getFlagValue('test-clock', () => false);
    },
  },
  /**
   * MeshCentral attended remote access: the approval-gated
   * connect flow, the policy UI and the session recordings surfaces. Off = the
   * legacy auto-start tunnel behavior. Route gating goes through
   * `useRemoteAccessApprovalGate` (tri-state); this accessor is for imperative
   * reads.
   */
  remoteAccessApproval: {
    enabled(): boolean {
      return getFlagValue('remote-access-approval', () => false);
    },
  },
  /**
   * The next remote access cut (v2): surfaces built ahead of their backend
   * that stay hidden where only v1 (`remoteAccessApproval`) is enabled.
   * Components read it reactively through `useFeatureFlag('remote-access-v2')`;
   * this accessor is for imperative reads.
   */
  remoteAccessV2: {
    enabled(): boolean {
      return getFlagValue('remote-access-v2', () => false);
    },
  },
  /**
   * Cloud Tenant Management. Route/sidebar gating goes through
   * `useTenantManagementGate` (tri-state); this accessor is for
   * imperative reads only.
   */
  tenantManagement: {
    enabled(): boolean {
      return getFlagValue('tenant-management', () => false);
    },
  },
  /**
   * Tenant Management Phase 2, which needs phase 1 on as well. Gating goes
   * through `useTenantManagementV2Gate` (tri-state); this accessor is for
   * imperative reads outside React (the notification resolver), where
   * not-yet-loaded reads as off.
   */
  tenantManagementV2: {
    enabled(): boolean {
      return getFlagValue('tenant-management', () => false) && getFlagValue('tenant-management-v2', () => false);
    },
  },
  /**
   * The Software module. Route and tab gating go through
   * `useFeatureFlagGate('software-management')` (tri-state); this accessor is
   * for imperative reads, where not-yet-loaded reads as off.
   */
  softwareManagement: {
    enabled(): boolean {
      return getFlagValue('software-management', () => false);
    },
  },
  /**
   * GraphQL through the federation router, read per request by
   * `graphqlPath()`. Not answered yet reads as off: the subgraphs' own paths
   * work wherever the router does.
   */
  graphqlRouter: {
    enabled(): boolean {
      return getFlagValue('graphql-router', () => false);
    },
  },
} as const;

/**
 * Feature flag keys
 */
export type FeatureFlagKey = keyof typeof featureFlags;
