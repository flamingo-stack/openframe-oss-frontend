'use client';

import { AiSettings } from '@/app/(app)/settings/ai-settings/components/ai-settings-view';
import { EditLinkGate } from '@/app/components/access/edit-link-gate';

/** Guardrails & AI Settings. Its edit form by link (`?edit=true`) needs Settings Manage (RBAC, `EditLinkGate`). */
export default function AiSettingsPage() {
  return (
    <EditLinkGate permission="SETTINGS_MANAGE">
      <AiSettings />
    </EditLinkGate>
  );
}
