'use client';

import type { ChatHostExtensions } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { AUDIT_EVENT_RECORD_TYPE } from '../lib/audit-mingo';
import { AuditEventChatCard } from './audit-event-chat-card';

/**
 * The chat's card for an audit event an answer shows (`data-record-cards` naming `record://audit_event/<eventId>`), a
 * type the lib has no card for. Module-level, so the chat's per-message card cache keeps each card across a stream.
 */
export const AUDIT_EVENT_RECORD_CARD: NonNullable<ChatHostExtensions['recordCard']> = {
  handles: type => type === AUDIT_EVENT_RECORD_TYPE,
  render: ref => <AuditEventChatCard eventId={ref.id} />,
};
