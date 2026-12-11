'use client';

import { TruncateText } from '@flamingo-stack/openframe-frontend-core/components/ui';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { graphql, useFragment } from 'react-relay';
import type { auditTargetBlock_event$key } from '@/__generated__/auditTargetBlock_event.graphql';
import { routes } from '@/lib/routes';
import { originToolLabel } from '../../audit/lib/audit-row';
import { auditCustomerText, auditDeviceText } from '../../audit/lib/audit-sentence';
import { AuditCopyableValue } from './audit-copyable-value';
import { AUDIT_EVENT_CARD_CLASS, AUDIT_EVENT_FIELDS_CLASS, AuditEventBlock } from './audit-event-block';
import { AuditEventField } from './audit-event-field';

const targetFragment = graphql`
  fragment auditTargetBlock_event on AuditEventDetails {
    eventId
    correlationId
    targetType
    targetTypeLabel
    targetId
    targetName
    organizationId
    organizationName
    organization {
      organizationId
      name
    }
    deviceId
    deviceName
    device {
      machineId
      displayName
      hostname
    }
    originTool
    userAgent
  }
`;

const LINK_CLASS = 'text-ods-accent transition-colors hover:text-ods-accent-hover hover:underline';

/** A customer or a device as it is now: its name and its page. */
interface LiveEntity {
  name: string;
  href: string;
}

/** A customer or a device as the record keeps it: its id, and its name at the time of the event (oss-lib #3358). */
interface StoredEntity {
  id: string | null | undefined;
  name: string | null | undefined;
}

/**
 * A customer or a device on the event: a link to its page while it exists. Once it is gone, no link: its name at the
 * time of the event, else its stored id (an event from before names were kept), and "Deleted" in the secondary tone.
 * Null when the event has none, so the cell draws its "—".
 */
function entityValue(stored: StoredEntity, live: LiveEntity | null): ReactNode {
  if (live) {
    return (
      <Link href={live.href} className={LINK_CLASS}>
        {live.name}
      </Link>
    );
  }
  const id = stored.id?.trim();
  if (!id) return null;
  const name = stored.name?.trim();
  return (
    <span className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
      {name ? <TruncateText>{name}</TruncateText> : <TruncateText mono>{id}</TruncateText>}
      <span className="shrink-0 text-ods-text-secondary text-h6">Deleted</span>
    </span>
  );
}

/**
 * Target, origin and IDs (brief 5.3): links on Customer and Device only; the two ids copy. A null reference is the
 * event still being read: a bar per value, the labels real.
 */
export function AuditTargetBlock({ eventRef }: { eventRef: auditTargetBlock_event$key | null }) {
  const event = useFragment(targetFragment, eventRef);
  const organization = event?.organization;
  const device = event?.device;
  return (
    <AuditEventBlock title="Target, origin and IDs">
      <div className={`${AUDIT_EVENT_CARD_CLASS} ${AUDIT_EVENT_FIELDS_CLASS}`}>
        <AuditEventField label="Target" value={event ? event.targetName || event.targetId : null} />
        <AuditEventField label="Target type" value={event ? event.targetTypeLabel || event.targetType : null} />
        <AuditEventField
          label="Customer"
          value={
            event
              ? entityValue(
                  { id: event.organizationId, name: event.organizationName },
                  organization
                    ? {
                        name: auditCustomerText(event) ?? organization.organizationId,
                        href: routes.customers.details(organization.organizationId),
                      }
                    : null,
                )
              : null
          }
        />
        <AuditEventField
          label="Device"
          value={
            event
              ? entityValue(
                  { id: event.deviceId, name: event.deviceName },
                  device
                    ? {
                        name: auditDeviceText(event) ?? device.machineId,
                        href: routes.devices.details(device.machineId),
                      }
                    : null,
                )
              : null
          }
        />
        <AuditEventField label="Tool" value={event ? originToolLabel(event.originTool) : null} />
        <AuditEventField label="User agent" value={event?.userAgent} />
        <AuditEventField
          label="Event ID"
          value={event ? <AuditCopyableValue value={event.eventId} label="Event ID" /> : null}
        />
        <AuditEventField
          label="Request ID"
          value={event?.correlationId ? <AuditCopyableValue value={event.correlationId} label="Request ID" /> : null}
        />
      </div>
    </AuditEventBlock>
  );
}
