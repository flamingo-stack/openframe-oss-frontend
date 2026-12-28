'use client';

import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useAiSettingsActions } from '@/app/(app)/settings/ai-settings/components/ai-settings-actions';
import { AiSettingsLayout } from '@/app/(app)/settings/ai-settings/components/ai-settings-layout';
import {
  DEVICE_GUARDRAILS_FORM_ID,
  DeviceGuardrailsTab,
} from '@/app/(app)/settings/ai-settings/components/device-guardrails/device-guardrails-tab';

interface DeviceGuardrailsViewProps {
  /** The flag that shows the page has not answered: the policy waits in its loading state, the actions disabled. */
  loading?: boolean;
}

/**
 * Settings › Device Guardrails (CU-17tkuw6h6ep): whether the person at a device must approve remote access, by default
 * for every customer. The Settings card's Device Guardrails tab with no tab rail: the policy reads, fails and saves on
 * its own, as under the rail. Edit Settings opens its form; `?edit=true` opens it at once. Back goes to Settings.
 */
export function DeviceGuardrailsView({ loading = false }: DeviceGuardrailsViewProps) {
  const searchParams = useSearchParams();
  const [isEditMode, setIsEditMode] = useState(searchParams.get('edit') === 'true');

  const actions = useAiSettingsActions({
    isEditMode,
    onEdit: () => setIsEditMode(true),
    onSave: () => {
      const form = document.getElementById(DEVICE_GUARDRAILS_FORM_ID);
      if (form instanceof HTMLFormElement) form.requestSubmit();
    },
    needsEveryCustomer: true,
  });

  return (
    <AiSettingsLayout
      // Disabled, not hidden, while the flag is read: the header keeps its shape when they come on.
      actions={loading ? actions.map(action => ({ ...action, disabled: true })) : actions}
      mobileBottomActions={isEditMode}
      title="Device Guardrails"
      subtitle="Whether the person at a device must approve remote access, by default for every customer."
    >
      <LoadingWhen loading={loading} label="Loading remote access settings">
        <DeviceGuardrailsTab isEditMode={isEditMode} onSaved={() => setIsEditMode(false)} />
      </LoadingWhen>
    </AiSettingsLayout>
  );
}
