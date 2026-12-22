'use client';

import { Link01BreakIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { type ActionRequirement, ActionsMenuDropdown } from '@flamingo-stack/openframe-frontend-core/components/ui';

interface AssignedArticleActionsCellProps {
  onUnassign: () => void;
  /**
   * Unassigning changes the article's assignments: Manage on the knowledge base (RBAC), read once by the table. Unmet,
   * Unassign is drawn disabled with the reason.
   */
  requires: ActionRequirement;
}

/**
 * The ⋯ menu of an assigned article: unassigning it is all there is to do.
 * `data-no-row-click` keeps the row's own link from firing underneath it.
 */
export function AssignedArticleActionsCell({ onUnassign, requires }: AssignedArticleActionsCellProps) {
  return (
    <div data-no-row-click className="pointer-events-auto flex justify-end">
      <ActionsMenuDropdown
        groups={[
          {
            items: [
              {
                id: 'unassign',
                label: 'Unassign',
                icon: <Link01BreakIcon className="size-[var(--icon-size-icon-size)] text-ods-text-secondary" />,
                onClick: onUnassign,
                requires,
              },
            ],
          },
        ]}
      />
    </div>
  );
}
