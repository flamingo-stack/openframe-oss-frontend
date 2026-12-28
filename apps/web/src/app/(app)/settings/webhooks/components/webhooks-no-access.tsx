import { Send01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { EmptyState } from '@/app/components/shared/empty-state';

/** What the webhook pages say to a person who may not open them. */
export function WebhooksNoAccess() {
  return (
    <EmptyState
      icon={<Send01Icon />}
      title="You don't have access to webhooks"
      description="Ask an owner or an admin of this workspace to manage them."
    />
  );
}
