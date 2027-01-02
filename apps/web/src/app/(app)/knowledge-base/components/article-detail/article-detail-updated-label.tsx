'use client';

import { TruncateText } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { DeletedUserAvatar } from '@/app/components/shared/deleted-user';
import type { UserSummary } from '@/graphql/users/user-summary-fields';

/**
 * The line under the date: who edited the article last, or only "Updated" when that is nobody but its writer, or
 * somebody without an account (an AI agent). Inline elements: it is a cell's label.
 */
export function ArticleDetailUpdatedLabel({ editor }: { editor: UserSummary | null }) {
  if (!editor) return 'Updated';
  if (!editor.deleted) {
    return (
      <TruncateText as="span" variant="h6" tone="secondary">
        {`Edited by ${editor.name}`}
      </TruncateText>
    );
  }
  return (
    <span className="flex min-w-0 items-center gap-[var(--spacing-system-xxs)]">
      <span className="shrink-0">Edited by</span>
      <DeletedUserAvatar size="sm" className="h-[1lh] w-[1lh]" />
      <TruncateText as="span" variant="h6" className="text-ods-error">
        {editor.name}
      </TruncateText>
    </span>
  );
}
