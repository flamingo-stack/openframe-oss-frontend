'use client';

import { Chevron02RightIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import Link from 'next/link';
import { graphql, useFragment } from 'react-relay';
import type { auditDeviceActivityBlock_event$key } from '@/__generated__/auditDeviceActivityBlock_event.graphql';
import { routes } from '@/lib/routes';
import { auditDeviceText } from '../../audit/lib/audit-sentence';
import { AUDIT_EVENT_CARD_CLASS, AUDIT_EVENT_LINK_CLASS, AuditEventBlock } from './audit-event-block';

const deviceActivityFragment = graphql`
  fragment auditDeviceActivityBlock_event on AuditEventDetails {
    deviceId
    deviceName
    device {
      machineId
      displayName
      hostname
    }
  }
`;

/**
 * "Device Activity", under a session's events: what else happened on the device is one click away, in its Activity tab
 * (PM, 22 Dec: a link, not a second list). Left out once the device is gone, its page with it.
 */
export function AuditDeviceActivityBlock({ eventRef }: { eventRef: auditDeviceActivityBlock_event$key }) {
  const event = useFragment(deviceActivityFragment, eventRef);
  const { device } = event;
  if (!device) return null;
  return (
    <AuditEventBlock title="Device Activity" data-loading-optional>
      <div className={AUDIT_EVENT_CARD_CLASS}>
        <Link
          href={routes.devices.details(device.machineId, { tab: 'activity' })}
          className={`${AUDIT_EVENT_LINK_CLASS} inline-flex max-w-full items-center gap-[var(--spacing-system-xxs)] text-h4`}
        >
          <span className="min-w-0 truncate">
            Open the Activity tab of {auditDeviceText(event) ?? device.machineId}
          </span>
          <Chevron02RightIcon aria-hidden className="size-4 shrink-0" />
        </Link>
      </div>
    </AuditEventBlock>
  );
}
