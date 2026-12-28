'use client';

import { MessageCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { MouseEvent } from 'react';
import { openMingoDialog } from '@/app/components/notifications/open-mingo-dialog';
import { navigatesCurrentWindow } from '@/lib/link-click';
import type { AuditChatLink } from '../../audit/lib/audit-event-fields';
import { AUDIT_EVENT_CARD_CLASS, AuditEventBlock } from './audit-event-block';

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
    <AuditEventBlock title="Message" data-loading-optional>
      <div
        className={`${AUDIT_EVENT_CARD_CLASS} flex flex-wrap items-center justify-between gap-[var(--spacing-system-s)]`}
      >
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
    </AuditEventBlock>
  );
}
