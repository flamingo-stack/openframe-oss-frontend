import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import {
  DataTable,
  DeviceCardCompact,
  SquareAvatar,
  TruncateText,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { formatTicketFullTimestamp } from '@flamingo-stack/openframe-frontend-core/utils';
import { DeletedUserAvatar } from '@/app/components/shared/deleted-user';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { getFullImageUrl } from '@/lib/image-url';
import type { Dialog } from '../types/dialog.types';
import { getTicketDeviceName } from '../utils/ticket-device-name';
import { formatTicketRowMeta } from '../utils/ticket-row-meta';
import { TICKET_STATUS_KIND } from '../utils/ticket-statistics';
import { UnassignedTicketCell } from './table-assignee-cell';

// The cells of the ticket tables' columns (`ticket-table-columns.tsx`): each in its card-row and its grid form, each
// drawing its own loading form while the row is read.

/**
 * The title over `<number> • <time>`; both lines draw their bars while the row is read. A ticket not read yet (no
 * creation time) has no title to fall back from: its line is empty, so `TruncateText` draws its bar.
 */
export function TicketTitleCell({ ticket }: { ticket: Dialog }) {
  return (
    <div className="flex min-w-0 flex-col justify-center">
      <TruncateText>{ticket.title || (ticket.createdAt ? 'Untitled Ticket' : '')}</TruncateText>
      {/* The sub-line only carries a relative time, so the full timestamp
          rides on hover exactly as on the board card. A native title, not
          TruncateText's tooltip: that one fires only when the text overflows. */}
      <div className="min-w-0" title={ticket.createdAt ? formatTicketFullTimestamp(ticket.createdAt) : undefined}>
        <TruncateText variant="h6" tone="secondary">
          {formatTicketRowMeta(ticket)}
        </TruncateText>
      </div>
    </div>
  );
}

/**
 * The title cell's grid form, on one line: the title, `<number> • <time>` beside it, and (on the /tickets list) the
 * count of unread client-chat messages at the end of the line. The full creation time rides on hover, as it does on
 * the card row's sub-line. A ticket not read yet has an empty title, which draws its bar.
 */
export function TicketTitleGridCell({
  ticket,
  getUnreadCount,
}: {
  ticket: Dialog;
  getUnreadCount?: (ticket: Dialog) => number | undefined;
}) {
  const loading = useLoadingScope();
  const unread = loading ? undefined : getUnreadCount?.(ticket);
  return (
    <div
      className="flex min-w-0 flex-1"
      title={ticket.createdAt ? formatTicketFullTimestamp(ticket.createdAt) : undefined}
    >
      <DataTable.Cell
        text={ticket.title || (ticket.createdAt ? 'Untitled Ticket' : '')}
        secondary={formatTicketRowMeta(ticket) || undefined}
        trailing={unread ? <TicketUnreadMark count={unread} /> : undefined}
      />
    </div>
  );
}

/** What the unread count is called: the same name on the card row's block and the grid's mark. */
export const unreadLabel = (count: number) => `${count} unread ${count === 1 ? 'message' : 'messages'}`;
/** The count as it is printed: capped, so the mark keeps its width. */
export const unreadText = (count: number) => (count > 99 ? '99+' : count);

/** The unread count in a grid row: a small accent mark at the end of the title's line. */
function TicketUnreadMark({ count }: { count: number }) {
  return (
    <span
      className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-ods-accent px-[var(--spacing-system-xsf)] font-bold text-ods-text-on-accent text-h6"
      aria-label={unreadLabel(count)}
    >
      {unreadText(count)}
    </span>
  );
}

/** The reporting device over its customer (`DeviceCardCompact`'s box); two bars while the row is read. */
export function TicketSourceCell({ ticket }: { ticket: Dialog }) {
  if (useLoadingScope()) {
    return (
      <div className="flex min-h-[60px] flex-col justify-center gap-1 py-2">
        <TextLineSkeleton type="h6" className="w-3/4" />
        <TextLineSkeleton type="h6" className="w-1/2" />
      </div>
    );
  }
  return (
    <DeviceCardCompact deviceName={getTicketDeviceName(ticket) || EMPTY_VALUE} organization={ticket.organizationName} />
  );
}

/** The source cell's grid form, on one line: the reporting device, its customer beside it. */
export function TicketSourceGridCell({ ticket }: { ticket: Dialog }) {
  if (useLoadingScope()) return <DataTable.Cell text="" />;
  return (
    <DataTable.Cell
      text={getTicketDeviceName(ticket) || EMPTY_VALUE}
      secondary={ticket.organizationName || undefined}
    />
  );
}

interface TicketAssigneeCellProps {
  ticket: Dialog;
  isArchived: boolean;
  isUserDeleted?: (id?: string | null) => boolean;
}

/** The assignee's avatar and name; the avatar's and the name's bars while the row is read (no assign picker). */
export function TicketAssigneeCell({ ticket, isArchived, isUserDeleted }: TicketAssigneeCellProps) {
  if (useLoadingScope()) {
    return (
      <div className="flex w-full min-w-0 items-center gap-2">
        <SquareAvatar alt="" size="sm" variant="round" className="shrink-0" />
        <TextLineSkeleton type="h4" className="w-3/4" />
      </div>
    );
  }
  const isDeletedAssignee = isUserDeleted?.(ticket.assignedTo) ?? false;
  if (ticket.assignedName) {
    // Assigned: display only — re-assigning lives on the details page.
    return (
      <div className="flex min-w-0 items-center gap-2">
        {isDeletedAssignee ? (
          <DeletedUserAvatar size="sm" />
        ) : (
          <SquareAvatar
            src={getFullImageUrl(ticket.assigneeImageUrl, ticket.assigneeImageHash)}
            alt={ticket.assignedName}
            fallback={ticket.assignedName}
            size="sm"
            variant="round"
            className="shrink-0"
          />
        )}
        <TruncateText className={isDeletedAssignee ? 'text-ods-error' : undefined}>{ticket.assignedName}</TruncateText>
      </div>
    );
  }
  // AI Handling rows offer no assignee affordance at all — the AI owns the
  // ticket (the board hides the card's assign slot the same way). An empty
  // cell, per design — not even a dash.
  if (ticket.statusKind === TICKET_STATUS_KIND.AI_ASSISTANCE) return null;
  // Unassigned: the ghost avatar + label, with the first assignment offered
  // right here (the board card's affordance). Not for archived rows. The AI
  // Handling early-return above already covers the take-over case - outside
  // that kind the AI is stopped and assigning is a plain change.
  return <UnassignedTicketCell ticketId={ticket.id} interactive={!isArchived} />;
}

/**
 * The assignee cell's grid form, on one line: the avatar and the name. The deleted mark is not one of the cell's
 * leading kinds, so it sits before the cell; an unassigned ticket keeps its first-assignment picker.
 */
export function TicketAssigneeGridCell({ ticket, isArchived, isUserDeleted }: TicketAssigneeCellProps) {
  if (useLoadingScope()) return <DataTable.Cell leading={{ type: 'avatar', name: '' }} text="" />;
  if (ticket.assignedName) {
    if (isUserDeleted?.(ticket.assignedTo)) {
      return (
        <div className="flex min-w-0 flex-1 items-center gap-[var(--spacing-system-xsf)]">
          <DeletedUserAvatar size="sm" />
          <DataTable.Cell text={ticket.assignedName} />
        </div>
      );
    }
    return (
      <DataTable.Cell
        leading={{
          type: 'avatar',
          src: getFullImageUrl(ticket.assigneeImageUrl, ticket.assigneeImageHash),
          name: ticket.assignedName,
        }}
        text={ticket.assignedName}
      />
    );
  }
  // As in the card row: the AI owns an AI Handling ticket, so the cell is empty.
  if (ticket.statusKind === TICKET_STATUS_KIND.AI_ASSISTANCE) return null;
  return <UnassignedTicketCell ticketId={ticket.id} interactive={!isArchived} />;
}
