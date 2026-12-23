/**
 * Centralized, typed registry of every internal app route.
 *
 * Single source of truth for navigation: instead of hand-writing path strings
 * (`router.push('/monitoring?tab=policies')`) scattered across the app, build
 * them here so paths, dynamic ids, and query params (tabs, filters) are all
 * type-checked.
 *
 * Static routes are plain strings; routes that take parameters are functions
 * whose options object is typed. Tab ids live in {@link TAB_IDS} and are the
 * source of truth shared with the in-page tab-component arrays.
 *
 *   router.push(routes.monitoring.root({ tab: 'policies' }));
 *   router.push(routes.customers.details(id, { tab: 'tickets' }));
 *   <Link href={routes.devices.details(deviceId)} />
 *
 * This module owns how URLs are *produced* — in-page tab state (useApiParams /
 * TabNavigation) is unchanged. URL/path values themselves are not changing, so
 * existing bookmarks stay valid.
 */
import type { LegalDocumentType } from '@flamingo-stack/openframe-frontend-core/utils';
import type {
  DeviceConnectivity,
  DeviceStatus,
  InsightSeverity,
  InsightStatus,
  MdmProfileStatus,
  NotificationEntityType,
} from '@/generated/schema-enums';

// --------------------------------------------------------------------------
// Tab ids (single source of truth, shared with the tab-component arrays)
// --------------------------------------------------------------------------

export const TAB_IDS = {
  customersList: ['active', 'archived'],
  customerDetails: [
    'devices',
    'users',
    'user-groups',
    'tickets',
    'logs',
    'worktime',
    'details',
    'custom-ai-assistant',
    'customer-ai-guardrails',
    'customer-device-guardrails',
    'memory',
    'assigned-articles',
    'incident-settings',
  ],
  customerEdit: ['details', 'ai-configuration', 'guardrails', 'device-guardrails'],
  deviceDetails: [
    'overview',
    'vulnerabilities',
    'policies',
    'queries',
    'security',
    'mdm',
    'agents',
    'tickets',
    'incidents',
    'hardware',
    'os',
    'network',
    'users',
    'local-accounts',
    'directory',
    'software',
    'remote-sessions',
    'device-logs',
    'assigned-articles',
    'activity',
  ],
  scriptDetails: ['details', 'executions'],
  softwareDetails: ['devices', 'vulnerabilities'],
  scheduleDetails: ['scripts', 'devices', 'runs', 'executions'],
  monitoring: ['policies', 'queries', 'profiles'],
  /**
   * The Logs page (`/logs-page`): the log lines, the audit log (gated by `audit-log`) and the access changes of client
   * identity (gated by `client-identity`).
   */
  logs: ['logs', 'audit', 'access-changes'],
  /** Query detail page (`/monitoring/query?id=`) — the panel under its tab bar. */
  queryDetails: ['results', 'devices'],
  settings: ['ai-settings', 'architecture', 'company-and-users', 'api-keys', 'sso-configuration', 'profile'],
  /** Settings → Employees (`/settings/employees`). */
  employees: ['users', 'invitations'],
  aiSettings: ['mingo', 'customer', 'guardrails', 'device-guardrails'],
  notifications: ['history'],
  incidents: ['current', 'snoozed', 'archived'],
  /**
   * An incident's page (`/incidents/details`): what it is, and What Was Done (gated by `incident-insurance-pdf`).
   * A grouped incident (`incident-groups`) has Affected, Timeline and What Was Done.
   */
  incidentDetails: ['overview', 'what-was-done', 'affected', 'timeline'],
  /** A directory user's page (`/users/details`). */
  // `overview` and `accounts` only with `client-identity` on (a profile's page); the rest are a directory account's.
  userDetails: ['details', 'devices', 'user-groups', 'licences', 'overview', 'accounts', 'tickets'],
  /** Mingo › Memory (`/mingo/memory`) and a customer's Memory tab: the rules, the notes, the forgotten facts. */
  mingoMemory: ['rules', 'notes', 'forgotten'],
  /** Mingo › Customization (`/mingo/customization`): how Mingo answers, and how Fae looks and answers. */
  mingoCustomization: ['mingo', 'fae'],
  /** An email-to-ticket mailbox's page (`/settings/email-to-ticket/details`): its held emails, its Block list. */
  mailboxDetails: ['held', 'block-list'],
} as const;

export type CustomerListTab = (typeof TAB_IDS.customersList)[number];
export type LogsTab = (typeof TAB_IDS.logs)[number];
export type CustomerDetailTab = (typeof TAB_IDS.customerDetails)[number];
export type CustomerEditTab = (typeof TAB_IDS.customerEdit)[number];
export type DeviceDetailTab = (typeof TAB_IDS.deviceDetails)[number];
export type IncidentsTab = (typeof TAB_IDS.incidents)[number];
export type IncidentDetailTab = (typeof TAB_IDS.incidentDetails)[number];
export type ScriptDetailTab = (typeof TAB_IDS.scriptDetails)[number];
export type SoftwareDetailTab = (typeof TAB_IDS.softwareDetails)[number];
export type ScheduleDetailTab = (typeof TAB_IDS.scheduleDetails)[number];
export type MonitoringTab = (typeof TAB_IDS.monitoring)[number];
export type QueryDetailTab = (typeof TAB_IDS.queryDetails)[number];
export type SettingsTab = (typeof TAB_IDS.settings)[number];
export type EmployeesTab = (typeof TAB_IDS.employees)[number];
export type AiSettingsTab = (typeof TAB_IDS.aiSettings)[number];
export type MingoMemoryTab = (typeof TAB_IDS.mingoMemory)[number];
export type MingoCustomizationTab = (typeof TAB_IDS.mingoCustomization)[number];

/**
 * What `/settings/billing-usage` can be asked to open on arrival. The app-wide
 * AI balance bar deep-links to the Manage AI Balance modal with it; the page
 * reads the param as the modal's open state and clears it on close.
 */
export const MANAGE_AI_BALANCE_ACTION = 'manageAiBalance';
export type BillingUsageAction = typeof MANAGE_AI_BALANCE_ACTION;
export type NotificationsTab = (typeof TAB_IDS.notifications)[number];
export type UserDetailTab = (typeof TAB_IDS.userDetails)[number];
export type MailboxDetailTab = (typeof TAB_IDS.mailboxDetails)[number];

// --------------------------------------------------------------------------
// Ticket prefill keys (shared with the ticket form and its page)
// --------------------------------------------------------------------------

/**
 * What another page can hand the NEW-ticket form to start from, as `/tickets/new`
 * query params ("Create Ticket" on an incident). One list: the builder's options,
 * the form's `TicketPrefill` and the page's reader all derive from it, so a key
 * cannot be added to one and silently dropped by another. Ids are the raw ones
 * the form's pickers use (`Organization.organizationId`, `Machine.machineId`,
 * `User.id`); the names label those picks before the option lists have loaded.
 * `insightId` is the STORED insight id (`CreateTicketInput.insightId`), which
 * links the ticket to the incident it is filed from; `insightTitle` labels it.
 * `insightGroupId` is the stored id of that incident's group
 * (`CreateTicketInput.insightGroupId`): the form links the ticket to the group
 * and reads the group's devices itself, as a list of them does not fit a URL.
 * `requesterId` is a profile id (`Profile.id`, client identity): the person the
 * ticket is for (New ticket for this person); `requesterName` labels it.
 */
export const TICKET_PREFILL_KEYS = [
  'title',
  'description',
  'organizationId',
  'organizationName',
  'deviceId',
  'deviceName',
  'assigneeId',
  'assigneeName',
  'insightId',
  'insightTitle',
  'insightGroupId',
  'requesterId',
  'requesterName',
] as const;

export type TicketPrefill = Partial<Record<(typeof TICKET_PREFILL_KEYS)[number], string>>;

// --------------------------------------------------------------------------
// Query-string helper
// --------------------------------------------------------------------------

type QueryValue = string | number | boolean | readonly string[] | undefined | null;

/**
 * Append a typed query object to a base path. Skips `undefined`/`null` values
 * and URL-encodes the rest, so every parametrized route shares identical query
 * semantics. An array becomes one repeated key per value (`?statuses=A&statuses=B`),
 * the form `useApiParams` writes and reads for its `array` params; an empty array
 * is skipped like `undefined`.
 */
function withQuery(base: string, query?: Record<string, QueryValue>): string {
  if (!query) return base;
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      for (const item of value) qs.append(key, item);
    } else {
      qs.set(key, String(value));
    }
  }
  const serialized = qs.toString();
  return serialized ? `${base}?${serialized}` : base;
}

// --------------------------------------------------------------------------
// Mingo dialog params
// --------------------------------------------------------------------------

/**
 * Query param that named the dialog open in the Mingo chat drawer the app once had.
 * Links written then (copied links, old bundles' notifications, bookmarks) still
 * carry it, on any route; `MingoDialogParamBridge` forwards them to the chat page.
 * Nothing writes it any more. See ROUTES.md § *Cross-cutting overlay params*.
 */
export const MINGO_DIALOG_PARAM = 'mingoDialog';

/**
 * Add (or, with `null`, remove) {@link MINGO_DIALOG_PARAM} on an app-relative URL,
 * preserving the path, the fragment, and the values of other params (which are
 * re-serialized through `URLSearchParams`, so their encoding may be normalized).
 *
 * A caller writing the result straight through `history.replaceState` must feed it
 * the LIVE location (`pathname + search + hash`), never a `routes.*` constant:
 * nothing normalizes it afterwards, and `trailingSlash: true` means a slash-less path
 * is one the static export's file host cannot resolve on reload. Passing a `routes.*`
 * value is fine when the result goes through `router.replace`, which does normalize.
 */
export function withMingoDialog(url: string, dialogId: string | null): string {
  const hashAt = url.indexOf('#');
  const hash = hashAt === -1 ? '' : url.slice(hashAt);
  const withoutHash = hashAt === -1 ? url : url.slice(0, hashAt);

  const queryAt = withoutHash.indexOf('?');
  const path = queryAt === -1 ? withoutHash : withoutHash.slice(0, queryAt);
  const params = new URLSearchParams(queryAt === -1 ? '' : withoutHash.slice(queryAt + 1));

  if (dialogId === null) {
    params.delete(MINGO_DIALOG_PARAM);
  } else {
    params.set(MINGO_DIALOG_PARAM, dialogId);
  }

  const serialized = params.toString();
  return `${path}${serialized ? `?${serialized}` : ''}${hash}`;
}

/** The chat page's `?view=` for "What to ask Mingo?" ({@link routes.mingo.whatToAsk}). */
const MINGO_WHAT_TO_ASK_VIEW = 'what-to-ask';

/**
 * Whether a chat page's query is "What to ask Mingo?" ({@link routes.mingo.whatToAsk}):
 * the view, and no `?id=` yet — the pick that creates the chat gives it one.
 */
export function isMingoWhatToAsk(query: Pick<URLSearchParams, 'get'>): boolean {
  return query.get('view') === MINGO_WHAT_TO_ASK_VIEW && !query.get('id');
}

// --------------------------------------------------------------------------
// The route registry
// --------------------------------------------------------------------------

/*
 * List paths that are both a plain string (`list`, ~30 call sites incl. the
 * navigation config) and the base of a `filtered(...)` builder — named once here so
 * the path still lives in exactly one place.
 */
const DEVICES_LIST_PATH = '/devices';
const TICKETS_LIST_PATH = '/tickets';
const INCIDENTS_LIST_PATH = '/incidents';
const PROFILE_DETAILS_PATH = '/monitoring/profiles/details';
const PROFILE_EDIT_PATH = '/monitoring/profiles/edit';

/*
 * The params that name the customer whose page this is, on pages that are not the customer's own
 * (CU-17tkuw6h6dc). The builders below write them; the pages that read them and the walk that finds
 * the customer a record was opened over (`CUSTOMER_PAGES`, `components/shared/customer-origin.ts`)
 * import them, so a rename changes every one of them or fails type-check. The customer's own page
 * names it by `?id=`, as every detail page does.
 */
/** One customer's Trash (`devices.trash`): the customer's `organizationId`. */
export const TRASH_CUSTOMER_PARAM = 'organizationId';
/** A directory group opened from a customer (`customers.group`): the customer that scopes its members. */
export const GROUP_CUSTOMER_PARAM = 'customerId';

export const routes = {
  root: '/',
  dashboard: '/dashboard',
  onboarding: '/onboarding',

  /** Mingo — a SaaS tenant's (an OSS tenant's pages redirect to `/dashboard`). */
  mingo: {
    /** Mingo's home, a new chat — a SaaS tenant's landing page (`getLandingPath`). */
    home: '/mingo',
    /**
     * One conversation as a page. The dialog id rides `?id=` like every detail page
     * (static export: no dynamic segment, see ROUTES.md). The canonical link to a chat
     * is {@link mingoDialogLink}, which builds this.
     */
    chat: (id: string | number) => withQuery('/mingo/chat', { id }),
    /**
     * "What to ask Mingo?": its suggestions in a new chat on the chat page, which becomes
     * that chat's own page ({@link routes.mingo.chat}) once a pick creates it.
     */
    whatToAsk: withQuery('/mingo/chat', { view: MINGO_WHAT_TO_ASK_VIEW }),
    /** Archived chats. */
    archive: '/mingo/archive',
    /**
     * What Mingo keeps across chats: the rules people saved, the notes Mingo wrote, the forgotten facts. `tab` opens
     * one of them (Rules when absent); `entry` opens one fact's history over the list (a rule an answer followed). A
     * customer's own list is its page's Memory tab (`routes.customers.details(id, { tab: 'memory' })`).
     */
    memory: (o?: { tab?: MingoMemoryTab; entry?: string }) =>
      withQuery('/mingo/memory', { tab: o?.tab, entry: o?.entry }),
    /**
     * How Mingo answers the technicians (`mingo`, the default tab) and how Fae looks and answers the customers' people
     * (`fae`): the Settings card's Mingo AI Chat and Default Customer AI Configuration tabs, as a page of their own.
     * `edit` opens the tab's edit form.
     */
    customization: (o?: { tab?: MingoCustomizationTab; edit?: boolean }) =>
      withQuery('/mingo/customization', { tab: o?.tab, edit: o?.edit }),
    /** What Fae may do for the customers' people, by default: Fae's guardrails. `edit` opens their edit form. */
    settings: (o?: { edit?: boolean }) => withQuery('/mingo/settings', { edit: o?.edit }),
  },

  /** What needs a person's approval. SaaS only; an OSS tenant redirects it to `/notifications`. */
  approvals: '/approvals',

  /** The AI-first setup wizard (flag `onboarding-v2`): the tenant Initial Setup, full screen. */
  setup: '/setup',
  helpCenter: {
    root: '/help-center',
    onboardingGuides: '/help-center/onboarding-guides',
    // Content detail pages follow the app-wide query-param convention rather than
    // a `[slug]` segment. Guide/release slugs are CMS content, so `output: 'export'`
    // cannot prerender them, and the native shell answers EVERY unprerendered path
    // with the root `index.html` — a `/onboarding-guides/<slug>` nav failed its RSC
    // fetch and hard-reloaded the app at `/`. A prerendered path + `?slug=` keeps it
    // a soft-nav. See help-center-content-href.ts, which maps content cards here.
    onboardingGuide: (slug: string) => withQuery('/help-center/onboarding-guides/detail', { slug }),
    roadmap: '/help-center/roadmap',
    releases: '/help-center/releases',
    release: (slug: string) => withQuery('/help-center/releases/detail', { slug }),
    // OpenSec's stories and CVE pages (flag `opensec`). `/stories` is the path the hub's page has too, so the page's
    // topic (its path under the Help Center) is the hub's.
    securityStories: '/help-center/stories',
    securityStory: (slug: string) => withQuery('/help-center/stories/detail', { slug }),
    securityCve: (cveId: string) => withQuery('/help-center/stories/cve', { id: cveId }),
    bugFixesAndEnhancements: '/help-center/bug-fixes-and-enhancements',
    tickets: '/help-center/tickets',
    faqs: '/help-center/faqs',
    trustCenter: '/help-center/trust-center',
    knowledgeBase: '/help-center/knowledge-base',
    // One page per legal document. `[docType]` is enumerable (the route's
    // `generateStaticParams` prerenders the lib's `LEGAL_DOCUMENT_TYPES`); the
    // Help Center links the ones the hub's list says are published.
    legal: (docType: LegalDocumentType) => `/help-center/legal/${docType}`,
  },
  worktime: '/worktime',

  /**
   * Standalone post-deletion page. Deliberately NOT under `/auth`: saas-tenant
   * (web) blocks the whole `/auth` subtree, and the page must be reachable in
   * every tenant mode right after the session is destroyed.
   */
  accountDeleted: '/account-deleted',

  /**
   * Public account-deletion instructions. Google Play requires a deletion
   * request URL reachable from a browser WITHOUT installing the app, and it
   * has to resolve for a visitor who cannot sign in (left the MSP, disabled by
   * an admin, lost the password) — so this sits outside `(app)` and `(auth)`
   * and assumes no session. The canonical URL is on the SHARED host
   * (`NEXT_PUBLIC_SHARED_HOST_URL`), the only host identical for every tenant:
   * per-tenant gateway hosts are learned at login and can't go in a store
   * listing.
   */
  accountDeletion: '/account-deletion',

  /**
   * Public installer download page (New Device → Send to Client): no login, no app chrome, outside `(app)`. saas-api
   * builds the link it hands out, `https://<tenant>/install/?token=<token>`; the token downloads the customer's
   * installer, so the page loads no analytics (`google-tag-manager.tsx`).
   */
  install: '/install',

  auth: {
    root: '/auth',
    login: '/auth/login',
    verify: '/auth/verify',
    invite: '/auth/invite',
    passwordReset: '/auth/password-reset',
    /**
     * Where every auth failure ends. `ref` is the auth server's reference for what went wrong: an
     * `AuthErrorCode` name (`SSO_SESSION_EXPIRED`) or the 8-character key of a message it stored for a
     * few minutes. The page resolves it through the `authErrorMessage` query and shows only what comes
     * back; nothing in this URL is rendered. The old `error=<text>` parameter is gone on purpose: it let
     * anyone put their own sentence on the page under our logo.
     */
    error: (o?: { ref?: string }) => withQuery('/auth/error', { ref: o?.ref }),
    /**
     * Where the auth server sends an SSO login whose identity has no account yet
     * (`openframe.sso.login.signup-continue-url`). The page reads the asserted identity from the
     * SAS session and collects only what SSO cannot supply: organization name and domain.
     */
    ssoContinue: '/auth/sso-continue',
    /**
     * Terminal notice for an SSO identity with no account in a login-only mobile build, where the web
     * would continue into `ssoContinue`. Nothing about the identity travels here.
     */
    noAccount: '/auth/no-account',
    /**
     * "Send me download link": the page the marketing site's button opens for a visitor who cannot
     * install here (a phone, a system with no installer). The backend emails the installer links.
     */
    downloadLink: '/auth/download-link',
    /**
     * "One Last Step": where the auth server parks an SSO flow that is about to CREATE a user - a new
     * member accepting an invitation, or a first login through a shared domain
     * (`openframe.sso.join-confirm-url`). The page confirms the identity + organization from the SAS
     * session and takes the Terms consent; nothing travels in the URL.
     */
    ssoJoin: '/auth/sso-join',
    /**
     * The browser end of a desktop sign-in, on the shared host: the gateway sends the outcome here in
     * the fragment, and the page shows it and hands it to the app's scheme. Its absolute address is
     * built by `desktopAuthReturnTarget`, which must match the gateway allow-list entry exactly.
     */
    desktopReturn: '/auth/desktop-return',
    /**
     * The desktop app's first-launch download hand-off, on the shared host: the app opens it in the
     * default browser, and the page asks the gateway for the download id in this browser's cookie and
     * hands it to the app's scheme (`lib/desktop-download-handoff.ts`).
     */
    desktopHandoff: '/auth/desktop-handoff',
  },

  customers: {
    list: (o?: { tab?: CustomerListTab }) => withQuery('/customers', { tab: o?.tab }),
    details: (id: string | number, o?: { tab?: CustomerDetailTab }) =>
      withQuery('/customers/details', { id, tab: o?.tab }),
    new: '/customers/new',
    edit: (id: string | number, o?: { tab?: CustomerEditTab }) => withQuery('/customers/edit', { id, tab: o?.tab }),
    // A directory group. `customerId`: the customer it was opened from, which scopes its members.
    group: (id: string | number, o?: { customerId?: string | number }) =>
      withQuery('/customers/group', { id, [GROUP_CUSTOMER_PARAM]: o?.customerId }),
  },

  devices: {
    list: DEVICES_LIST_PATH,
    /**
     * The Devices list narrowed to some customers and statuses (`?organizationIds=`,
     * `?statuses=`, what `useDevicesUrlParams` reads). `organizationIds` are the RAW
     * `Organization.organizationId` values. An empty list means the page default (every
     * customer; managed devices), so it is dropped like an absent option.
     * `connectivity` narrows to devices online or offline right now (`?connectivity=`).
     * `sort: 'clientOutdated'` lists devices with an outdated OpenFrame client first (`?sort=`, what
     * `parseDeviceListSort` reads), without narrowing the list to them.
     */
    filtered: (o: {
      organizationIds?: readonly string[];
      statuses?: readonly DeviceStatus[];
      connectivity?: readonly DeviceConnectivity[];
      sort?: 'clientOutdated';
    }) =>
      withQuery(DEVICES_LIST_PATH, {
        organizationIds: o.organizationIds,
        statuses: o.statuses,
        connectivity: o.connectivity,
        sort: o.sort,
      }),
    /**
     * The Trash: devices waiting to be deleted, and deleted ones. `organizationId`: one customer's, opened from its
     * Devices tab (the same id its list locks).
     */
    trash: (o?: { organizationId?: string | number }) =>
      withQuery('/devices/trash', { [TRASH_CUSTOMER_PARAM]: o?.organizationId }),
    /** The tenant's remote sessions on every device - a page tab beside the Devices list. */
    remoteSessions: '/devices/remote-sessions',
    new: (o?: { organizationId?: string }) => withQuery('/devices/new', { organizationId: o?.organizationId }),
    details: (id: string | number, o?: { tab?: DeviceDetailTab; action?: 'runScript' }) =>
      withQuery('/devices/details', { id, tab: o?.tab, action: o?.action }),
    remoteShell: (id: string | number) => withQuery('/devices/details/remote-shell', { id }),
    remoteDesktop: (id: string | number) => withQuery('/devices/details/remote-desktop', { id }),
    fileManager: (id: string | number) => withQuery('/devices/details/file-manager', { id }),
    remoteSessionRecording: (id: string | number) => withQuery('/devices/details/remote-session', { id }),
    /** A running session, followed view-only; keyed by the session id (the recording route keys on a file). */
    liveSession: (id: string | number) => withQuery('/devices/details/live-session', { id }),
  },

  scripts: {
    list: '/scripts',
    new: '/scripts/new',
    archived: '/scripts/archived',
    schedules: {
      list: '/scripts/schedules',
      archived: '/scripts/schedules/archived',
      new: '/scripts/schedules/new',
      details: (id: string | number, o?: { tab?: ScheduleDetailTab }) =>
        withQuery('/scripts/schedules/details', { id, tab: o?.tab }),
      /** One fire of a schedule. `id` is the `ScheduleRun` global id, not the schedule's. */
      run: (id: string | number) => withQuery('/scripts/schedules/run', { id }),
      edit: (id: string | number) => withQuery('/scripts/schedules/edit', { id }),
      devices: (id: string | number) => withQuery('/scripts/schedules/devices', { id }),
    },
    details: (id: string | number, o?: { tab?: ScriptDetailTab }) => withQuery('/scripts/details', { id, tab: o?.tab }),
    run: (id: string | number) => withQuery('/scripts/details/run', { id }),
    edit: (id: string | number) => withQuery('/scripts/edit', { id }),
    execution: (id: string | number) => withQuery('/scripts/executions', { id }),
  },

  /**
   * Fleet software inventory. The three views are separate routes, not `?tab=`
   * views of one page (like `/scripts` vs `/scripts/schedules`), so they have no
   * `TAB_IDS` entry — `SoftwareTabNavigation` navigates between them.
   */
  software: {
    list: '/software',
    /** Software Actions — install/update runs, dispatched and scheduled. */
    actions: '/software/actions',
    vulnerabilities: '/software/vulnerabilities',
    install: '/software/install',
    update: '/software/update',
    /**
     * Update <software> from the software's page: the same route as Update
     * Software, on one title (`softwareId`), the package picked by the server.
     */
    updateSoftware: (softwareId: string | number) => withQuery('/software/update', { softwareId }),
    /** One title's Auto-update settings, by `Software.id`. */
    autoUpdate: (id: string | number) => withQuery('/software/auto-update', { id }),
    /** Adopt <software>: reinstall a hand-installed title with its adoption package, by `Software.id`. */
    adopt: (id: string | number) => withQuery('/software/adopt', { id }),
    /**
     * Software Update Details — one install or update run, by its Software
     * Action id (the opaque one the Software Actions table links by; the run's
     * executionId is accepted too).
     */
    action: (id: string | number) => withQuery('/software/actions/action', { id }),
    /** A CVE id (`CVE-2024-38063`) rides as `id`, like every other detail page. */
    vulnerability: (cveId: string) => withQuery('/software/vulnerability', { id: cveId }),
    details: (id: string | number, o?: { tab?: SoftwareDetailTab }) =>
      withQuery('/software/details', { id, tab: o?.tab }),
    /**
     * OS & Updates (flag `os-patching`): the Windows updates and versions of the fleet. `customers` narrows the page
     * to those organizations (`organizationId`s), as the page's own filter writes it.
     */
    os: '/software/os',
    /** One OS update, by `OsUpdate.id`. */
    osUpdate: (id: string | number) => withQuery('/software/os/update', { id }),
    /** How OpenFrame installs OS updates: the auto-update policies and the settings beside them. */
    osSettings: '/software/os/settings',
    osPolicyNew: '/software/os/policy/new',
    /** One auto-update policy's form, by `OsUpdatePolicy.id`. */
    osPolicy: (id: string | number) => withQuery('/software/os/policy', { id }),
  },

  monitoring: {
    root: (o?: { tab?: MonitoringTab }) => withQuery('/monitoring', { tab: o?.tab }),
    query: (id: string | number, o?: { tab?: QueryDetailTab }) => withQuery('/monitoring/query', { id, tab: o?.tab }),
    queryNew: '/monitoring/query/new',
    queryEdit: (id: string | number) => withQuery('/monitoring/query/edit', { id }),
    policy: (id: string | number) => withQuery('/monitoring/policy', { id }),
    /** The built-in health checks: their defaults and exceptions. */
    checks: '/monitoring/checks',
    /** A built-in check's page, by its key (`InsightCheck.check`, e.g. `resource-win-disk-low`). */
    check: (check: string) => withQuery('/monitoring/check', { id: check }),
    policyNew: '/monitoring/policy/new',
    policyEdit: (id: string | number) => withQuery('/monitoring/policy/edit', { id }),
    /** The Configuration Profiles list: a tab of Monitoring. */
    profiles: withQuery('/monitoring', { tab: 'profiles' satisfies MonitoringTab }),
    profileDetails: PROFILE_DETAILS_PATH,
    profile: (id: string | number, o?: { status?: MdmProfileStatus }) =>
      withQuery(PROFILE_DETAILS_PATH, { id, status: o?.status }),
    profileNew: '/monitoring/profiles/new',
    profileEditPath: PROFILE_EDIT_PATH,
    profileEdit: (id: string | number) => withQuery(PROFILE_EDIT_PATH, { id }),
    /** The built-in Disk encryption profile: which customers must encrypt, and their PCs (`windows-mdm`). */
    diskEncryption: '/monitoring/profiles/disk-encryption',
  },

  tickets: {
    list: TICKETS_LIST_PATH,
    /**
     * The Tickets list with the view it reads from its URL (`TicketsView`): `status`
     * holds ticket STATUS IDS (the tenant's own statuses, not an enum) and narrows both
     * views: the table's rows, and the board's lanes to the named statuses. No
     * `viewMode` = the page default (the board).
     */
    filtered: (o: { status?: readonly string[]; viewMode?: 'table' | 'board' }) =>
      withQuery(TICKETS_LIST_PATH, { status: o.status, viewMode: o.viewMode }),
    /** `edit` opens an existing ticket; a `TicketPrefill` starts a NEW one — one or the other, never both. */
    new: (o?: { edit: string } | TicketPrefill) => withQuery('/tickets/new', o),
    dialog: (id: string | number, o?: { tab?: 'chat' }) => withQuery('/tickets/dialog', { id, tab: o?.tab }),
    archive: '/tickets/archive',
    statuses: '/tickets/statuses',
  },

  logs: {
    page: '/logs-page',
    /** The Logs page on a tab; no tab = the log lines. */
    root: (o?: { tab?: LogsTab }) => withQuery('/logs-page', { tab: o?.tab }),
    /** One audit event, by its stored id (`AuditEvent.eventId`, not the Relay id: the list's and the page's differ). */
    auditEvent: (eventId: string) => withQuery('/logs-page/audit-event', { id: eventId }),
    /** The page needs all five params — a missing one redirects to `logs.page`. */
    details: (
      id: string | number,
      o: { ingestDay: string; toolType: string; eventType: string; timestamp?: string | null },
    ) => withQuery('/log-details', { id, ...o }),
  },

  // UI says "incident"; the API says "insight". `id` is `Insight.id`, the opaque
  // handle the `insight(id:)` query takes, or with `incident-groups` on `InsightGroup.id`, which
  // `insightGroup(id:)` takes: the details page tells them apart by the handle's type.
  incidents: {
    list: INCIDENTS_LIST_PATH,
    /**
     * The Incidents list narrowed by severity (`?severity=`) and status (`?status=`,
     * both `INCIDENT_FILTER_PARAMS`) on a tab (`?tab=`, default `current`). A status
     * narrows within the tab's own statuses: on Current, `NEW` + `ACKNOWLEDGED` leaves
     * out the resolved incidents waiting to be archived.
     */
    filtered: (o: { severity?: readonly InsightSeverity[]; status?: readonly InsightStatus[]; tab?: IncidentsTab }) =>
      withQuery(INCIDENTS_LIST_PATH, { tab: o.tab, severity: o.severity, status: o.status }),
    details: (id: string | number, o?: { tab?: IncidentDetailTab }) =>
      withQuery('/incidents/details', { id, tab: o?.tab }),
    /** The tenant's Incident Settings: the defaults every customer without its own section gets. */
    settings: '/incidents/settings',
  },

  knowledgeBase: {
    list: '/knowledge-base',
    new: (o?: { folderId?: string | number }) => withQuery('/knowledge-base/new', { folderId: o?.folderId }),
    archive: '/knowledge-base/archive',
    details: (id: string | number) => withQuery('/knowledge-base/details', { id }),
    edit: (id: string | number) => withQuery('/knowledge-base/edit', { id }),
    folder: (id: string | number) => withQuery('/knowledge-base/folders', { id }),
  },

  settings: {
    root: (o?: { tab?: SettingsTab }) => withQuery('/settings', { tab: o?.tab }),
    employees: '/settings/employees',
    employeeDetails: (id: string | number) => withQuery('/settings/employees/details', { id }),
    aiSettings: (o?: { tab?: AiSettingsTab; edit?: boolean }) =>
      withQuery('/settings/ai-settings', { tab: o?.tab, edit: o?.edit }),
    /**
     * Whether the person at a device must approve remote access, by default for every customer: the Settings card's
     * Device Guardrails tab as a card and page of its own on a SaaS tenant (an OSS tenant keeps the tab). `edit` opens
     * its edit form.
     */
    deviceGuardrails: (o?: { edit?: boolean }) => withQuery('/settings/device-guardrails', { edit: o?.edit }),
    apiKeys: '/settings/api-keys',
    /** Outbound webhooks: the addresses that get OpenFrame events, a tab beside API Keys. */
    webhooks: {
      list: '/settings/webhooks',
      /** The workspace's limits and retry schedule for every webhook. */
      deliverySettings: '/settings/webhooks/delivery-settings',
    },
    sso: '/settings/sso',
    architecture: '/settings/architecture',
    downloadApps: '/settings/download-apps',
    /** The MSP's brand on the Fae desktop app: product name, color and icons. */
    branding: '/settings/branding',
    billingUsage: (o?: { action?: BillingUsageAction }) => withQuery('/settings/billing-usage', { action: o?.action }),
    /** Tenant-wide device logs (the per-device ones are the device's `device-logs` tab). */
    troubleshooting: '/settings/troubleshooting',
    /** Email to ticket: the support mailboxes whose forwarded mail becomes tickets. `id` is the Relay id. */
    emailToTicket: {
      list: '/settings/email-to-ticket',
      // `id`: the mailbox Generate already created and nobody has saved yet, so a reload or Back resumes its setup.
      // `emailSignIn`: the send-only sign-in's answer, carried on when Edit sends a mailbox still in setup here.
      new: (o?: { id?: string | number; emailSignIn?: string | null }) =>
        withQuery('/settings/email-to-ticket/new', { id: o?.id, emailSignIn: o?.emailSignIn }),
      details: (id: string | number, o?: { tab?: MailboxDetailTab }) =>
        withQuery('/settings/email-to-ticket/details', { id, tab: o?.tab }),
      edit: (id: string | number) => withQuery('/settings/email-to-ticket/edit', { id }),
      /** Tickets on Hold: the held emails of every mailbox, waiting for a technician (contract part D). */
      held: '/settings/email-to-ticket/held',
    },
  },

  /**
   * Cloud Tenant Management: Microsoft 365 / Google Workspace directory
   * connections. A module of its own — the sidebar's "Integrations" item — not a
   * Settings section (it sat under `/settings/tenant-management` until 2026-09;
   * `not-found.tsx` remaps the old paths). Sub-pages take the connection id as
   * `?id=` like every other detail page (static-export constraint, see ROUTES.md).
   */
  cloudTenantManagement: {
    list: '/cloud-tenant-management',
    // `id`: the connection a New flow already created, so a reload or Back resumes it instead of a blank form.
    new: (o?: { id?: string | number }) => withQuery('/cloud-tenant-management/new', { id: o?.id }),
    details: (id: string | number) => withQuery('/cloud-tenant-management/details', { id }),
    edit: (id: string | number) => withQuery('/cloud-tenant-management/edit', { id }),
    reconnect: (id: string | number) => withQuery('/cloud-tenant-management/reconnect', { id }),
    disconnect: (id: string | number) => withQuery('/cloud-tenant-management/disconnect', { id }),
    delete: (id: string | number) => withQuery('/cloud-tenant-management/delete', { id }),
  },

  // Directory users of every connected tenant. `id` is an account id: the page shows that account's person. With
  // `client-identity` on, `id` is a profile id (an account id still opens that account's page), and `account` names
  // the profile's directory account whose tabs and actions the page shows.
  users: {
    list: '/users',
    details: (id: string | number, o?: { tab?: UserDetailTab; account?: string }) =>
      withQuery('/users/details', { id, tab: o?.tab, account: o?.account }),
    edit: (id: string | number) => withQuery('/users/edit', { id }),
    /**
     * Link accounts (client identity, the join wizard): `id` the person it opens from; `with` the other profile, which
     * opens the review of that pair (a Possible duplicates row) instead of the candidates.
     */
    link: (id: string | number, o?: { with?: string }) => withQuery('/users/link', { id, with: o?.with }),
  },

  /**
   * `entity`: only the viewer's notifications about one device or incident, as a row's unread count opens them.
   * `id` is the raw stored id (`Machine.machineId`, `Insight.insightId`), not a Relay id; `name` only labels the
   * scope on the page.
   */
  notifications: (o?: {
    tab?: NotificationsTab;
    entity?: { type: NotificationEntityType; id: string; name?: string };
  }) =>
    withQuery('/notifications', {
      tab: o?.tab,
      entityType: o?.entity?.type,
      entityId: o?.entity?.id,
      entityName: o?.entity?.name || undefined,
    }),

  checkout: {
    success: '/checkout/success',
    cancel: '/checkout/cancel',
  },
} as const;

/**
 * Canonical, page-independent URL for SHARING or deep-linking a Mingo dialog —
 * what "Copy chat link" writes and what a notification tap navigates to.
 *
 * It is the chat ROUTE. Links written by older bundles (`/dashboard?mingoDialog=`)
 * keep working: `MingoDialogParamBridge` forwards `?mingoDialog=` on any route to
 * this page.
 */
export function mingoDialogLink(dialogId: string): string {
  return routes.mingo.chat(dialogId);
}
