'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { PenEditIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import {
  LoadingWhen,
  type PageActionButton,
  PageLayout,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { notFound } from 'next/navigation';
import { useId, useState } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { deliverySettingsViewQuery as SettingsQueryType } from '@/__generated__/deliverySettingsViewQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';
import { useWebhooksAccess } from '../../hooks/use-webhooks-access';
import { toDeliverySettings } from '../../utils/delivery-settings-fields';
import { WebhooksNoAccess } from '../webhooks-no-access';
import { DeliverySettingsForm } from './delivery-settings-form';
import { DeliverySettingsOverview } from './delivery-settings-overview';

const settingsQuery = graphql`
  query deliverySettingsViewQuery {
    webhookSettings {
      ...deliverySettingsFields_settings
    }
  }
`;

const PARENTS = [{ label: 'Webhooks', href: routes.settings.webhooks.list }];

/** `/settings/webhooks/delivery-settings`: the limits and the retry schedule every webhook of the workspace runs with. */
export function DeliverySettingsView() {
  const gate = useFeatureFlagGate('webhooks-settings');
  if (gate === 'off') notFound();

  const handleBack = useSafeBack(routes.settings.webhooks.list);
  useColumnParents(PARENTS);
  const access = useWebhooksAccess();
  const formId = useId();
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const ready = gate === 'on' && access.view === 'allowed';
  const stopEditing = () => setIsEditing(false);

  const actions: PageActionButton[] = isEditing
    ? [
        { label: 'Cancel', variant: 'outline', onClick: stopEditing, disabled: isSaving },
        {
          label: 'Save Settings',
          variant: 'accent',
          loading: isSaving,
          disabled: isSaving,
          // The title bar is outside the form.
          onClick: () => {
            const form = document.getElementById(formId);
            if (form instanceof HTMLFormElement) form.requestSubmit();
          },
        },
      ]
    : [
        {
          label: 'Edit Settings',
          variant: 'outline',
          icon: <PenEditIcon className="size-5 text-ods-text-secondary" />,
          onClick: () => setIsEditing(true),
        },
      ];

  return (
    <PageLayout
      title="Delivery Settings"
      subtitle="How OpenFrame sends events to your webhooks."
      backButton={{ label: 'Back', onClick: handleBack }}
      actions={ready && access.manage ? actions : undefined}
      actionsVariant="primary-buttons"
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
    >
      {access.view === 'denied' ? (
        <WebhooksNoAccess />
      ) : (
        <LoadingWhen loading={!ready}>
          <ContentErrorBoundary message="Couldn't load the delivery settings.">
            <SettingsLoading formId={formId} isEditing={isEditing} onSaving={setIsSaving} onSaved={stopEditing} />
          </ContentErrorBoundary>
        </LoadingWhen>
      )}
    </PageLayout>
  );
}

interface SettingsReaderProps {
  formId: string;
  isEditing: boolean;
  onSaving: (saving: boolean) => void;
  onSaved: () => void;
}

function SettingsLoading(props: SettingsReaderProps) {
  return (
    <LoadingSuspense label="Loading delivery settings">
      <SettingsReader {...props} />
    </LoadingSuspense>
  );
}

function SettingsReader(props: SettingsReaderProps) {
  if (useLoadingScope()) return <DeliverySettingsOverview />;
  return <SettingsLive {...props} />;
}

function SettingsLive({ formId, isEditing, onSaving, onSaved }: SettingsReaderProps) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<SettingsQueryType>(
    settingsQuery,
    {},
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  const settings = toDeliverySettings(data.webhookSettings);
  if (!isEditing) return <DeliverySettingsOverview settings={settings} />;
  return <DeliverySettingsForm id={formId} settings={settings} onSaving={onSaving} onSaved={onSaved} />;
}
