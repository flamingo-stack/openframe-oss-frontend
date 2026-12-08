'use client';

import { CheckIcon, Copy02Icon, MessageCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, TruncateText } from '@flamingo-stack/openframe-frontend-core/components/ui';
import Link from 'next/link';
import type { MouseEvent, ReactNode } from 'react';
import { graphql, useFragment } from 'react-relay';
import type { auditEventSections_actor$key } from '@/__generated__/auditEventSections_actor.graphql';
import type { auditEventSections_alert$key } from '@/__generated__/auditEventSections_alert.graphql';
import type { auditEventSections_target$key } from '@/__generated__/auditEventSections_target.graphql';
import { openMingoDialog } from '@/app/components/notifications/open-mingo-dialog';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { InfoCell } from '@/app/components/shared/info-cell';
import { useCopyToClipboard } from '@/app/hooks/use-copy-to-clipboard';
import { presentationFor } from '@/lib/exhaustive-map';
import { navigatesCurrentWindow } from '@/lib/link-click';
import { routes } from '@/lib/routes';
import { AUDIT_ACTOR_TYPE_LABELS } from '../../audit/lib/audit-actor';
import { type AuditChatLink, auditApprovedBy, auditOutcomeAlert } from '../../audit/lib/audit-event-fields';
import { originToolLabel } from '../../audit/lib/audit-row';

/*
 * The event page's blocks (brief 5.3). Each reads its own fields; a null reference is the event still being read, and
 * the block draws its loading form (a bar per value, the labels real).
 */

const alertFragment = graphql`
  fragment auditEventSections_alert on AuditEventDetails {
    outcome
    reason
  }
`;

const actorFragment = graphql`
  fragment auditEventSections_actor on AuditEventDetails {
    actorType
    actorEmail
    onBehalfOfName
    sessionId
    sourceIp
    approverName
    details
  }
`;

const targetFragment = graphql`
  fragment auditEventSections_target on AuditEventDetails {
    eventId
    correlationId
    targetType
    targetTypeLabel
    targetId
    targetName
    organizationId
    organization {
      organizationId
      name
    }
    deviceId
    device {
      machineId
      displayName
      hostname
    }
    originTool
    userAgent
  }
`;

export const CARD_CLASS =
  'w-full rounded-[6px] border border-ods-border bg-ods-card p-[var(--spacing-system-s)] content-md:p-[var(--spacing-system-m)]';
/** The value-over-label cells of a block, in as many columns as the content width holds. */
const FIELDS_CLASS = 'grid grid-cols-1 gap-[var(--spacing-system-m)] content-md:grid-cols-2 content-lg:grid-cols-4';
const LINK_CLASS = 'text-ods-accent transition-colors hover:text-ods-accent-hover hover:underline';

/** A titled block of the page, its heading as the JSON panels write theirs. */
export function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex w-full flex-col gap-3">
      <h3 className="text-ods-text-secondary text-h5">{title}</h3>
      {children}
    </section>
  );
}

/** One value-over-label cell; a missing value draws the muted "—" (`InfoCell`), a bar while the event is read. */
function Field({ label, value }: { label: string; value: ReactNode }) {
  return <InfoCell label={label} value={value} className="gap-[var(--spacing-system-xxs)]" />;
}

/** A stored id with its Copy button (Event ID, Request ID). */
function CopyableValue({ value, label }: { value: string; label: string }) {
  const { copy, copied } = useCopyToClipboard({
    successDescription: `${label} copied to clipboard`,
    errorDescription: `Unable to copy the ${label.toLowerCase()}`,
  });
  return (
    <span className="flex min-w-0 items-center gap-[var(--spacing-system-xxs)]">
      <TruncateText mono>{value}</TruncateText>
      <Button variant="bare" size="icon-inline" type="button" onClick={() => copy(value)} aria-label={`Copy ${label}`}>
        {copied ? <CheckIcon className="text-ods-success" /> : <Copy02Icon className="text-ods-text-secondary" />}
      </Button>
    </span>
  );
}

/** A customer or a device as it is now: its name and its page. */
interface LiveEntity {
  name: string;
  href: string;
}

/**
 * A customer or a device on the event: a link to its page while it exists; its stored id and "Deleted" in the
 * secondary tone, with no link, once it is gone (the record keeps only the id). Null when the event has none, so the
 * cell draws its "—".
 */
function entityValue(storedId: string | null | undefined, live: LiveEntity | null): ReactNode {
  if (live) {
    return (
      <Link href={live.href} className={LINK_CLASS}>
        {live.name}
      </Link>
    );
  }
  const id = storedId?.trim();
  if (!id) return null;
  return (
    <span className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
      <TruncateText mono>{id}</TruncateText>
      <span className="shrink-0 text-ods-text-secondary text-h6">Deleted</span>
    </span>
  );
}

/** On FAILURE (a retry may help) or REFUSED (it will not), the alert with the reason. */
export function AuditOutcomeAlertBlock({ eventRef }: { eventRef: auditEventSections_alert$key | null }) {
  const event = useFragment(alertFragment, eventRef);
  const alert = event ? auditOutcomeAlert(event.outcome, event.reason) : null;
  if (!alert) return null;
  return (
    <AttentionAlert
      variant={alert.variant}
      title={alert.title}
      description={alert.lines.map(line => (
        <span key={line} className="block">
          {line}
        </span>
      ))}
      data-loading-optional
    />
  );
}

/**
 * An AI chat message: the audit log keeps no message text (BE 7 Dec), so the block leads to the chat. A Mingo chat
 * opens over the page where the dock can hold it (else on its page); a new-tab click takes the link as it is.
 */
export function AuditMessageBlock({ link }: { link: AuditChatLink | null }) {
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!link?.mingoDialogId || !navigatesCurrentWindow(event)) return;
    event.preventDefault();
    openMingoDialog(link.mingoDialogId);
  };
  return (
    <section aria-label="Message" className="flex w-full flex-col gap-3" data-loading-optional>
      <h3 className="text-ods-text-secondary text-h5">Message</h3>
      <div className={`${CARD_CLASS} flex flex-wrap items-center justify-between gap-[var(--spacing-system-s)]`}>
        <p className="text-ods-text-secondary text-h4">
          {link
            ? 'The audit log does not keep the message text. Open the chat to read it.'
            : 'The audit log does not keep the message text.'}
        </p>
        {link && (
          <Button
            variant="outline"
            size="small"
            linkProps={{ href: link.href, onClick: open }}
            leftIcon={<MessageCircleIcon />}
          >
            Open chat
          </Button>
        )}
      </div>
    </section>
  );
}

/**
 * Actor: who did it, on whose behalf, from where, approved by whom. `actor`: the actor's line, as the header writes
 * it. Roles stay hidden until RBAC.
 */
export function AuditActorBlock({
  eventRef,
  actor,
}: {
  eventRef: auditEventSections_actor$key | null;
  actor: string | null;
}) {
  const event = useFragment(actorFragment, eventRef);
  return (
    <Block title="Actor">
      <div className={`${CARD_CLASS} ${FIELDS_CLASS}`}>
        <Field label="Actor" value={actor} />
        <Field
          label="Actor type"
          value={event ? (presentationFor(AUDIT_ACTOR_TYPE_LABELS, event.actorType) ?? event.actorType) : null}
        />
        <Field label="Email" value={event?.actorEmail} />
        <Field label="On behalf of" value={event?.onBehalfOfName} />
        <Field label="Session" value={event?.sessionId} />
        <Field label="IP address" value={event?.sourceIp} />
        <Field label="Approved by" value={event ? auditApprovedBy(event.approverName, event.details) : null} />
      </div>
    </Block>
  );
}

/** Target, origin and IDs: links on Customer and Device only; the two ids copy. */
export function AuditTargetBlock({ eventRef }: { eventRef: auditEventSections_target$key | null }) {
  const event = useFragment(targetFragment, eventRef);
  const organization = event?.organization;
  const device = event?.device;
  return (
    <Block title="Target, origin and IDs">
      <div className={`${CARD_CLASS} ${FIELDS_CLASS}`}>
        <Field label="Target" value={event ? event.targetName || event.targetId : null} />
        <Field label="Target type" value={event ? event.targetTypeLabel || event.targetType : null} />
        <Field
          label="Customer"
          value={
            event
              ? entityValue(
                  event.organizationId,
                  organization
                    ? {
                        name: organization.name?.trim() || organization.organizationId,
                        href: routes.customers.details(organization.organizationId),
                      }
                    : null,
                )
              : null
          }
        />
        <Field
          label="Device"
          value={
            event
              ? entityValue(
                  event.deviceId,
                  device
                    ? {
                        name: device.displayName?.trim() || device.hostname?.trim() || device.machineId,
                        href: routes.devices.details(device.machineId),
                      }
                    : null,
                )
              : null
          }
        />
        <Field label="Tool" value={event ? originToolLabel(event.originTool) : null} />
        <Field label="User agent" value={event?.userAgent} />
        <Field label="Event ID" value={event ? <CopyableValue value={event.eventId} label="Event ID" /> : null} />
        <Field
          label="Request ID"
          value={event?.correlationId ? <CopyableValue value={event.correlationId} label="Request ID" /> : null}
        />
      </div>
    </Block>
  );
}
