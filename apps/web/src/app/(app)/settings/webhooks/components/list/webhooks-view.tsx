'use client';

import { PlusCircleIcon, Settings01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { LoadingWhen, type PageActionButton, PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { notFound } from 'next/navigation';
import { useState } from 'react';
import { ContentErrorBoundary } from '@/app/components/shared';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';
import { ApiAccessTabs } from '../../../components/api-access-tabs';
import { API_DOCUMENTATION_ACTION } from '../../../components/api-documentation-action';
import { useWebhooksAccess } from '../../hooks/use-webhooks-access';
import type { WebhookDialog } from '../../utils/webhook-dialog';
import { WebhookDialogs } from '../dialogs/webhook-dialogs';
import { WebhooksNoAccess } from '../webhooks-no-access';
import type { OpenWebhookDialog } from './webhook-row-menu';
import { WebhooksTable } from './webhooks-table';

/** `/settings/webhooks`: the addresses that get OpenFrame events. */
export function WebhooksView() {
  const gate = useFeatureFlagGate('webhooks-settings');
  if (gate === 'off') notFound();

  const handleBack = useSafeBack(routes.settings.root());
  const access = useWebhooksAccess();
  const [opened, setOpened] = useState<{ dialog: WebhookDialog; opener: HTMLElement | null } | null>(null);
  const open: OpenWebhookDialog = (dialog, opener = focusedElement()) => setOpened({ dialog, opener });
  const close = () => {
    setOpened(null);
    // After the dialog is gone: while it is open it pulls the focus back into itself.
    requestAnimationFrame(() => opened?.opener?.focus());
  };
  const ready = gate === 'on' && access.view === 'allowed';

  return (
    <>
      <ApiAccessTabs activeTab="webhooks" />
      <PageLayout
        title="Webhooks"
        actions={ready ? pageActions(access.manage, () => open({ kind: 'add' })) : undefined}
        className="bg-ods-bg px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
        backButton={{ label: 'Back', onClick: handleBack }}
      >
        {access.view === 'denied' ? (
          <WebhooksNoAccess />
        ) : (
          <TableLayoutScope fill>
            {/* Neither answer is known yet: the list's loading form, and nothing is asked for. */}
            <LoadingWhen loading={!ready}>
              <ContentErrorBoundary message="Couldn't load the webhooks.">
                {/* Until the access is known the loading list is drawn as for most people: with the menus. */}
                <WebhooksTable canManage={access.view === 'loading' || access.manage} onOpen={open} />
              </ContentErrorBoundary>
            </LoadingWhen>
          </TableLayoutScope>
        )}
      </PageLayout>
      {opened && <WebhookDialogs dialog={opened.dialog} onOpen={next => open(next, opened.opener)} onClose={close} />}
    </>
  );
}

function focusedElement(): HTMLElement | null {
  return document.activeElement instanceof HTMLElement ? document.activeElement : null;
}

function pageActions(canManage: boolean, onAdd: () => void): PageActionButton[] {
  const actions: PageActionButton[] = [
    {
      label: 'Delivery Settings',
      icon: <Settings01Icon className="h-5 w-5" color="currentColor" />,
      variant: 'outline',
      href: routes.settings.webhooks.deliverySettings,
    },
    API_DOCUMENTATION_ACTION,
  ];
  if (canManage) {
    actions.push({ label: 'Add Webhook', icon: <PlusCircleIcon size={20} />, variant: 'outline', onClick: onAdd });
  }
  return actions;
}
