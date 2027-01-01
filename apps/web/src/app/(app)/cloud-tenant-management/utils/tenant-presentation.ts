/* oxlint-disable max-lines -- Over 300 lines since before the limit (2026-11-23). Split it by responsibility when you
 * work on it, and never let it grow. */
// Presentation tables for Cloud Tenant Management.
//
// Every enum → label/variant/copy decision lives here, declared with
// `satisfies Record<Enum, …>` so a widened enum (after `generate-enums`) stops
// type-checking until the new value is given an answer. Read with
// `presentationFor` because values reach the UI as plain strings and a backend
// ahead of the SDL is a runtime possibility, not a forgotten branch.

import {
  accessStateTag,
  type ProviderLogo,
  providerMark,
  type TenantAccessState,
  type TenantProvider,
  type TenantStatusTag,
  unattributedLabel,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import {
  DirectoryAccessState,
  DirectoryCapability,
  DirectoryConsentIssueKind,
  DirectoryConsentOutcome,
  DirectoryIntuneState,
  DirectoryLicenseFilter,
  DirectoryProvider,
  DirectoryRuleKind,
} from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import { formatDate, formatTimeWithSeconds, toValidDate } from '@/lib/format-date';
import type { Instant } from '@/lib/graphql-scalars';

// The list's own tables (access state tag, provider name and mark, "Last read", user count) live in
// the core library beside the list view, over unions that restate these schema enums. This is where
// the two are held together: a schema enum widened by `generate-enums` fails to type-check here
// until the library's table answers for the new value.
type CoveredBy<Schema extends Library, Library extends string> = Schema;
export type ListTablesCoverSchema = [
  CoveredBy<DirectoryAccessState, TenantAccessState>,
  CoveredBy<DirectoryProvider, TenantProvider>,
];

const READABLE_STATES = [
  DirectoryAccessState.READ_ONLY,
  DirectoryAccessState.WRITE_AVAILABLE,
  DirectoryAccessState.WRITE_ENABLED,
] as const;

type ReadableAccessState = (typeof READABLE_STATES)[number];

const READABLE_STATE_SET: ReadonlySet<string> = new Set(READABLE_STATES);

/** A connection whose last probe actually read the directory — what "connected" means on every screen. */
export function isReadable(state: string | null | undefined): boolean {
  return state != null && READABLE_STATE_SET.has(state);
}

// What to do about a probe that did not read the directory: the provider's raw code
// (`NO_CREDENTIAL`, …) means nothing to an MSP, so the UI says who has to act.
const ACCESS_STATE_HINT = {
  [DirectoryAccessState.DISCONNECTED]:
    "OpenFrame can't read this directory yet. Ask the customer's admin to open the consent link, then check again.",
  [DirectoryAccessState.PENDING]:
    'The admin approved access and Microsoft is still applying it. This usually takes a few minutes.',
  [DirectoryAccessState.NOT_AUTHORISED]:
    "The directory refused access. Ask the customer's admin to grant consent with the link, then check again.",
  [DirectoryAccessState.CONSENT_REVOKED]:
    "The customer's admin removed OpenFrame's access. Generate a new link and ask them to consent again.",
} satisfies Record<Exclude<DirectoryAccessState, ReadableAccessState>, string>;

/**
 * Whether a "Check Connection" that answered with this state failed: the directory could not be read and someone has
 * to act. A pending grant is not a failure: Microsoft finishes applying it by itself.
 */
export function isFailedCheck(state: string | null | undefined): boolean {
  return !isReadable(state) && state !== DirectoryAccessState.PENDING;
}

/**
 * A person paused the sync of a directory OpenFrame can still read. A disconnected tenant is disabled as well, and what
 * it says is Disconnected.
 */
export function isSyncPaused(connection: {
  readonly enabled: boolean;
  readonly access: { readonly state: string };
}): boolean {
  return !connection.enabled && isReadable(connection.access.state);
}

/** "Paused by Roman Smith on 05/01/26." (Figma 3051-7925); a connection paused before this was recorded has neither. */
export function syncPausedDescription(by: string | null | undefined, at: Instant | null | undefined): string | null {
  const date = toValidDate(at);
  const on = date ? ` on ${formatDate(date)}` : '';
  if (by) return `Paused by ${by}${on}.`;
  return date ? `Paused${on}.` : null;
}

/** The sentence under a failed "Check Connection"; an unknown state falls back to its tag label. */
export function accessStateHint(state: string | null | undefined): string {
  return presentationFor(ACCESS_STATE_HINT, state) ?? accessStateTag(state).label;
}

/** The tag beside "Check Connection" once a probe has answered (Figma 2097-122274). */
export function checkResultTag(access: { readonly state: string }): TenantStatusTag {
  return isReadable(access.state)
    ? { label: 'Connected and readable', variant: 'success' }
    : accessStateTag(access.state);
}

export interface ConsentAlert {
  variant: 'warning' | 'error';
  message: string;
}

/** `lastConsentInfo` as the alert reads it; the component unpacks it, so the fragment's fields stay its own. */
export interface ConsentAttempt {
  readonly outcome: string;
  readonly deniedTiers: readonly string[];
  /** The tiers of its `NOT_FINISHED` issues: the admin left the chain on a Microsoft screen, or is still on one. */
  readonly unfinishedTiers: readonly string[];
  /** The issues themselves render in their own card below the alert. */
  readonly hasIssues: boolean;
}

const NOT_CONNECTED_YET = "Tenant is still not connected. Data aren't available yet.";

// The admin consented and the provider has not applied the grant yet: CONNECTED with nothing readable. Saying "not
// connected" here contradicts the consent the page just recorded (CU-86akr2je2: a connected outcome clears that text).
const PENDING_GRANT =
  'Connected. Microsoft is still applying access, which usually takes a few minutes. Data appear here once it finishes.';

type FailedConsentOutcome = Exclude<
  DirectoryConsentOutcome,
  typeof DirectoryConsentOutcome.CONNECTED | typeof DirectoryConsentOutcome.PARTIAL
>;

// The Microsoft outcomes and ERROR are the product copy verbatim. Google's two and EXPIRED have no
// copy yet and follow its pattern: what happened, then Reconnect.
const FAILED_CONSENT_MESSAGE = {
  [DirectoryConsentOutcome.DENIED]: () =>
    "The admin cancelled Google's consent screen. Use Reconnect and approve the requested permissions.",
  [DirectoryConsentOutcome.WRONG_DOMAIN]: domain =>
    `The Google account that signed in isn't a verified admin of ${domain}. Use Reconnect and sign in as a Super Admin of ${domain}.`,
  [DirectoryConsentOutcome.SIGN_IN_FAILED]: () =>
    "Microsoft sign-in didn't complete. It was cancelled or couldn't be verified. Use Reconnect and sign in again.",
  [DirectoryConsentOutcome.NOT_ADMIN]: () =>
    "The account that signed in isn't a Global Administrator or Privileged Role Administrator. Use Reconnect and sign in with one of these roles.",
  [DirectoryConsentOutcome.WRONG_TENANT]: domain =>
    `The admin signed in to a different Microsoft 365 organization. Use Reconnect and sign in with an admin account from ${domain}.`,
  [DirectoryConsentOutcome.NOT_CONSENTED]: () =>
    "Microsoft couldn't find approval for the OpenFrame app in this organization. Use Reconnect to approve it again. If this keeps happening, contact support.",
  [DirectoryConsentOutcome.ERROR]: () =>
    'Something went wrong while connecting this tenant. Try Reconnect in a few minutes. If it keeps failing, contact support.',
  [DirectoryConsentOutcome.EXPIRED]: () =>
    "The consent link expired before it was used. Use Reconnect to generate a new link and send it to the customer's admin.",
} satisfies Record<FailedConsentOutcome, (domain: string) => string>;

// Unanswered tiers get the backend's own instruction for them (`DirectoryConsentIssueMessages`).
const FINISH_WITH_RECONNECT =
  'Use Reconnect and have the admin approve every screen until Microsoft returns to OpenFrame.';

// PARTIAL with declined tiers is verbatim from Figma (settings 2885-2333), and unanswered ones follow its pattern. A
// PARTIAL with neither is a tier Microsoft itself failed, which the issues card below names.
function partialMessage({
  deniedTiers,
  unfinishedTiers,
}: Pick<ConsentAttempt, 'deniedTiers' | 'unfinishedTiers'>): string {
  const declined = deniedTiers.join(', ');
  const unfinished = unfinishedTiers.join(', ');
  if (declined && unfinished) {
    return `Connected with limited access. The admin declined some permissions: ${declined}, and hasn't finished approving: ${unfinished}. ${FINISH_WITH_RECONNECT}`;
  }
  if (unfinished) {
    return `Connected with limited access. The admin hasn't finished approving: ${unfinished}. ${FINISH_WITH_RECONNECT}`;
  }
  if (declined) {
    return `Connected with limited access. The admin declined some permissions: ${declined}. Use Reconnect to approve them if you need that data.`;
  }
  return 'Connected with limited access. Some permissions were not granted.';
}

/**
 * The alert under the details card: how the last consent attempt ended, from `lastConsentInfo`.
 * A clean CONNECTED says nothing, and neither does a readable tenant with no attempt on record; an
 * unreadable one keeps the generic sentence (no attempt recorded, or a grant revoked since), or says the grant is
 * still being applied when the access state is PENDING.
 */
export function consentAlert(
  attempt: ConsentAttempt | null | undefined,
  { readable, pending = false, domain }: { readable: boolean; pending?: boolean; domain: string | null | undefined },
): ConsentAlert | null {
  const notConnectedYet: ConsentAlert | null = readable
    ? null
    : { variant: 'warning', message: pending ? PENDING_GRANT : NOT_CONNECTED_YET };
  if (!attempt) return notConnectedYet;

  if (attempt.outcome === DirectoryConsentOutcome.PARTIAL) {
    return { variant: 'warning', message: partialMessage(attempt) };
  }
  if (attempt.outcome === DirectoryConsentOutcome.CONNECTED) {
    return readable && attempt.hasIssues
      ? { variant: 'warning', message: 'Connected. Some permissions are not active yet.' }
      : notConnectedYet;
  }
  const failed = presentationFor(FAILED_CONSENT_MESSAGE, attempt.outcome);
  // An outcome newer than this build reads as no outcome at all.
  return failed ? { variant: 'error', message: failed(domain || "the customer's domain") } : notConnectedYet;
}

// The issue's own tag beside its tier. A provider error names who failed (the way Entra and Google
// put their brand on their own error pages); a pending grant is grey because it settles by itself, and an unanswered
// tier amber because only Reconnect finishes it.
const CONSENT_ISSUE_TAG = {
  [DirectoryConsentIssueKind.PROVIDER_ERROR]: (providerLabel: string) => ({
    label: `${providerLabel} error`,
    variant: 'error',
  }),
  [DirectoryConsentIssueKind.PERMISSIONS_PENDING]: () => ({ label: 'Pending', variant: 'grey' }),
  [DirectoryConsentIssueKind.NOT_FINISHED]: () => ({ label: 'Not finished', variant: 'warning' }),
} satisfies Record<DirectoryConsentIssueKind, (providerLabel: string) => TenantStatusTag>;

/** Tag for a consent issue's kind; an unknown kind renders as itself in grey. */
export function consentIssueTag(kind: string, provider: string): TenantStatusTag {
  const tag = presentationFor(CONSENT_ISSUE_TAG, kind);
  return tag ? tag(providerPresentation(provider).label) : { label: kind, variant: 'grey' };
}

/** The provider's error code, or null for none: the backend writes `unknown` when the provider gave none. */
export function consentIssueCode(providerCode: string | null | undefined): string | null {
  return providerCode && providerCode !== 'unknown' ? providerCode : null;
}

const AADSTS_CODE = /^AADSTS(\d+)$/;

/**
 * Microsoft's own error lookup for an AADSTS code (the "Error code lookup tool" its sign-in docs
 * point to). Google publishes no such page for its OAuth error tokens, so they get none.
 */
export function providerErrorLookupUrl(code: string | null): string | null {
  const digits = code ? AADSTS_CODE.exec(code)?.[1] : undefined;
  return digits ? `https://login.microsoftonline.com/error?code=${digits}` : null;
}

export interface ConsentIssueReport {
  readonly provider: string;
  readonly domain: string | null;
  readonly occurredAt: string | null;
  readonly tier: string | null;
  readonly code: string | null;
  readonly correlationId: string | null;
  readonly message: string;
}

/**
 * "Copy details": one issue as plain text for a support ticket, the block Entra's "Copy info to
 * clipboard" hands out. The instant stays the wire's UTC — support correlates on it, not on local time.
 */
export function consentIssueReport(report: ConsentIssueReport): string {
  const lines: [string, string | null][] = [
    ['Provider', providerPresentation(report.provider).label],
    ['Domain', report.domain],
    ['Tier', report.tier],
    ['Error code', report.code],
    ['Correlation ID', report.correlationId],
    ['Time (UTC)', report.occurredAt],
    ['Message', report.message],
  ];
  return lines
    .filter((line): line is [string, string] => Boolean(line[1]))
    .map(([label, value]) => `${label}: ${value}`)
    .join('\n');
}

export interface ProviderPresentation {
  label: string;
  Logo: ProviderLogo;
  /** Second line of the provider radio (Figma 2097-122192). */
  radioDescription: string;
  /** Consent card copy on New / details-not-connected (Figma 2097-122222). */
  consentInstruction: string;
  /** Consent card copy on Reconnect (Figma 2108-81037). */
  reapproveInstruction: string;
  /** Label of the "open the consent link" action. */
  openLabel: string;
  /** Row label for the provider's own directory id on the details page. */
  directoryIdLabel: string;
  /** "Authorised by" row on the details page. */
  authorisedBy: string;
}

// Copy is verbatim from the Figma frames for Microsoft. Google has no frame of
// its own (the Phase 1 doc calls it "the only screen that cannot be drawn"), so
// its consent copy mirrors Microsoft's with the Super Admin wording — a data gap
// one string each to replace when the copy is written.
const PROVIDER_COPY = {
  [DirectoryProvider.MICROSOFT_365]: {
    radioDescription: 'One approval from a Global Administrator. No CSP relationship, no GDAP.',
    consentInstruction:
      "Open the link below and sign in as a Global Administrator of the customer's tenant, then approve the requested permissions. No CSP or GDAP relationship is required.",
    reapproveInstruction:
      "To update or re-approve OpenFrame's access, open the link below and sign in as a Global Administrator of the customer's tenant. Existing settings stay unchanged until consent is granted again.",
    openLabel: 'Open in Microsoft Entra',
    directoryIdLabel: 'Directory (tenant) ID',
    authorisedBy: 'Entra admin consent · one action, no CSP or GDAP relationship',
  },
  [DirectoryProvider.GOOGLE_WORKSPACE]: {
    radioDescription: 'Two actions from a Super Admin, then a verification read. No reseller agreement.',
    consentInstruction:
      "Open the link below and sign in as a Super Admin of the customer's Google Workspace, then approve the requested permissions.",
    reapproveInstruction:
      "To update or re-approve OpenFrame's access, open the link below and sign in as a Super Admin of the customer's Google Workspace. Existing settings stay unchanged until consent is granted again.",
    openLabel: 'Open in Google Admin',
    directoryIdLabel: 'Google customer ID',
    authorisedBy: "Google OAuth admin consent · one link, trusted from the customer's service account",
  },
} satisfies Record<DirectoryProvider, ProviderCopy>;

type ProviderCopy = Omit<ProviderPresentation, 'label' | 'Logo'>;

const UNKNOWN_PROVIDER: ProviderCopy = {
  radioDescription: '',
  consentInstruction: 'Open the link below and approve the requested permissions in the provider admin console.',
  reapproveInstruction: 'Open the link below and re-approve the requested permissions in the provider admin console.',
  openLabel: 'Open consent link',
  directoryIdLabel: 'Directory ID',
  authorisedBy: 'Admin consent',
};

/** Presentation for a provider; an unknown value keeps its raw name and a neutral mark. */
export function providerPresentation(provider: string | null | undefined): ProviderPresentation {
  // Name and mark are the library's (the list draws them too); the copy is this module's.
  return { ...providerMark(provider), ...(presentationFor(PROVIDER_COPY, provider) ?? UNKNOWN_PROVIDER) };
}

/** The providers the picker offers, in Figma order (Microsoft first). */
export const PROVIDER_ORDER: readonly DirectoryProvider[] = [
  DirectoryProvider.MICROSOFT_365,
  DirectoryProvider.GOOGLE_WORKSPACE,
];

const CAPABILITY_LABELS = {
  [DirectoryCapability.USERS]: 'Users',
  [DirectoryCapability.GROUPS]: 'Groups',
  [DirectoryCapability.ORG_UNITS]: 'Org units',
  [DirectoryCapability.LICENSES]: 'Licences',
  [DirectoryCapability.DEVICES]: 'Devices',
  [DirectoryCapability.AUDIT_LOGS]: 'Audit logs',
  [DirectoryCapability.OAUTH_APPS]: 'OAuth apps',
  [DirectoryCapability.ADMIN_ROLES]: 'Admin roles',
} satisfies Record<DirectoryCapability, string>;

/** "Scopes held" — labels in declaration order; an unknown capability keeps its raw name. */
export function capabilityLabels(capabilities: readonly string[]): string[] {
  return capabilities.map(capability => presentationFor(CAPABILITY_LABELS, capability) ?? capability);
}

/** "Scopes held" plus Intune when it is AVAILABLE: its permission hides under Devices, which a basic consent holds too. */
export function scopesHeldLabels(capabilities: readonly string[], intune: string | null | undefined): string[] {
  const labels = capabilityLabels(capabilities);
  return intune === DirectoryIntuneState.AVAILABLE ? [...labels, 'Intune'] : labels;
}

const LICENSE_FILTER_LABELS = {
  [DirectoryLicenseFilter.HAS_UNUSED_SEATS]: 'Has unused seats',
  [DirectoryLicenseFilter.NO_PURCHASED_TOTAL]: 'No purchased total',
  [DirectoryLicenseFilter.NOT_READ_YET]: 'Not read yet',
} satisfies Record<DirectoryLicenseFilter, string>;

/** An option of the list's Licences funnel; an unknown value keeps its raw name. */
export function licenseFilterLabel(value: string): string {
  return presentationFor(LICENSE_FILTER_LABELS, value) ?? value;
}

const RULE_KIND_LABELS = {
  [DirectoryRuleKind.ALL]: 'All accounts',
  [DirectoryRuleKind.DOMAIN]: 'Domain',
  [DirectoryRuleKind.GROUP]: 'Group',
  [DirectoryRuleKind.ORG_UNIT]: 'Org unit',
} satisfies Record<DirectoryRuleKind, string>;

/** "Match by" — a rule kind's label; an unknown kind keeps its raw name. */
export function ruleKindLabel(kind: string): string {
  return presentationFor(RULE_KIND_LABELS, kind) ?? kind;
}

/**
 * The kinds the rule editor offers, in Figma order: org units exist on Google Workspace only. `ALL` is not one of
 * them: a whole-directory claim is the "One customer owns this tenant" mode, never a rule beside other customers'.
 */
export function ruleKindsFor(provider: string | null | undefined): DirectoryRuleKind[] {
  return provider === DirectoryProvider.GOOGLE_WORKSPACE
    ? [DirectoryRuleKind.DOMAIN, DirectoryRuleKind.GROUP, DirectoryRuleKind.ORG_UNIT]
    : [DirectoryRuleKind.DOMAIN, DirectoryRuleKind.GROUP];
}

/** A rule kind in a sentence: "domains", "org units". */
export function ruleKindPlural(kind: string): string {
  return `${ruleKindLabel(kind).toLowerCase()}s`;
}

/** A group or org unit the directory no longer has, named the same way on every page: "Clinicians (deleted)". */
export function deletedLabel(name: string): string {
  return `${name} (deleted)`;
}

/**
 * A rule value as text, in the rules table and the values picker (whose chips take text only). `name` is the name to
 * show (`lastKnownName`), which a value deleted before names were kept has none of: its id then, so the user can tell
 * which to remove.
 */
export function ruleValueLabel(value: {
  readonly id: string;
  readonly name: string | null | undefined;
  readonly deleted?: boolean;
}): string {
  const name = value.name ?? value.id;
  return value.deleted ? deletedLabel(name) : name;
}

/**
 * The badge beside a rule's values while `deleted` of them are gone from the directory (the rule keeps them, and
 * claims nobody through them), or `null` while none are.
 */
export function deletedValuesBadge(deleted: number): string | null {
  if (deleted <= 0) return null;
  return deleted === 1 ? 'Deleted value' : `${deleted} deleted values`;
}

/** A bound customer whose organization document is gone: there is no name left to show. */
export const UNKNOWN_CUSTOMER = 'Unknown customer';

/**
 * Why a customer bound to a directory is no longer an active one ("Archived", "Deleted"), or `null` while it is. Such a
 * customer stays bound and editable, its users count as unattributed, and it cannot be bound anew. Active is the
 * backend's own test (`DirectoryActiveOrganizations`): a legacy organization with no status is active. Deleting one
 * flips its status and keeps its document, so a missing document (`null`) is broken data, read as deleted too.
 */
export function inactiveCustomerBadge(
  organization: { readonly status: string | null | undefined } | null | undefined,
): string | null {
  if (!organization || organization.status === 'DELETED') return 'Deleted';
  return organization.status == null || organization.status === 'ACTIVE' ? null : 'Archived';
}

export interface AttributionSummary {
  text: string;
  /** Some synced users belong to no customer (Figma draws the cell in the warning colour). */
  warning: boolean;
}

/**
 * The details card's Attribution cell (Figma 3065-17490, 3051-7925), worded as the list's Customers cell words it;
 * `null` until the first sync counts anyone.
 */
export function attributionSummary(
  unattributed: number | null | undefined,
  users: number | null | undefined,
): AttributionSummary | null {
  if (unattributed == null) return null;
  const text = unattributedLabel(unattributed, users);
  return text ? { text, warning: true } : { text: 'Fully attributed', warning: false };
}

/** The two-tone "11/12/24 09:43:00" of a consent issue's time; `null` = no time. */
export function formatConnectedAt(iso: string | null | undefined): { date: string; time: string } | null {
  const date = toValidDate(iso);
  return date ? { date: formatDate(date), time: formatTimeWithSeconds(date) } : null;
}
