'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useAiSettingsActions } from '@/app/(app)/settings/ai-settings/components/ai-settings-actions';
import { AiSettingsLayout } from '@/app/(app)/settings/ai-settings/components/ai-settings-layout';
import {
  GUARDRAILS_FORM_ID,
  GuardrailsTab,
} from '@/app/(app)/settings/ai-settings/components/guardrails/guardrails-tab';

/**
 * Mingo › Settings: what Fae may do for the customers' people by default, the Settings card's Default Customer AI
 * Guardrails tab with no tab rail. The guardrails read, fail and save on their own, as under the rail. Edit Settings
 * opens their form; `?edit=true` opens it at once. A section's own page: no breadcrumbs.
 */
export function MingoSettingsView() {
  const searchParams = useSearchParams();
  const [isEditMode, setIsEditMode] = useState(searchParams.get('edit') === 'true');

  const actions = useAiSettingsActions({
    isEditMode,
    onEdit: () => setIsEditMode(true),
    onSave: () => {
      const form = document.getElementById(GUARDRAILS_FORM_ID);
      if (form instanceof HTMLFormElement) form.requestSubmit();
    },
  });

  return (
    <AiSettingsLayout
      actions={actions}
      mobileBottomActions={isEditMode}
      title="Settings"
      subtitle="What Fae may do for your customers’ people, by default."
      subPage={false}
    >
      <GuardrailsTab isEditMode={isEditMode} onSaved={() => setIsEditMode(false)} />
    </AiSettingsLayout>
  );
}
