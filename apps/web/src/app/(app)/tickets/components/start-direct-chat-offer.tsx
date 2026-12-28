'use client';

import { ChatsIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { type ActionRequirement, Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';

/**
 * The direct-chat offer an open AI-assisted ticket shows in the composer's place. Left out while the ticket loads (the
 * loading form draws the typical ticket's composer below), so it carries `data-loading-optional`. Starting the chat
 * needs Manage on Tickets (RBAC): unmet, the button is drawn disabled with the reason.
 */
export function StartDirectChatOffer({
  onStart,
  starting,
  requires,
}: {
  onStart: () => void;
  starting: boolean;
  requires: ActionRequirement;
}) {
  return (
    <div
      data-loading-optional
      className="mt-[var(--spacing-system-xsf)] flex items-start gap-[var(--spacing-system-m)]"
    >
      <p className="min-w-0 flex-1 text-ods-text-secondary text-h6">
        The AI assistant will be stopped and you will be able to communicate with the user directly.
      </p>
      <RequirementTooltip requires={requires} className="shrink-0">
        <Button
          variant="outline"
          onClick={onStart}
          disabled={starting || isUnmet(requires)}
          leftIcon={<ChatsIcon size={24} className="text-ods-text-secondary" />}
          className="shrink-0"
        >
          {starting ? 'Starting...' : 'Start Direct Chat'}
        </Button>
      </RequirementTooltip>
    </div>
  );
}
