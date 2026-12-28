'use client';

import { PenEditIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { PageActionButton } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useMemo } from 'react';
import { useEveryCustomerRequirement } from '@/app/hooks/use-every-customer-requirement';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';

interface UseAiSettingsActionsArgs {
  isEditMode: boolean;
  onEdit: () => void;
  onSave: () => void;
  /** Shows "Saving..." label on Save. */
  isSaving?: boolean;
  /** Extra reasons to disable Save beyond `isSaving` (e.g. missing required fields). */
  isSaveDisabled?: boolean;
  /** The backend saves this default only for a person with every customer (Fae's look, remote access). */
  needsEveryCustomer?: boolean;
}

/**
 * Edit Settings, and Save in edit mode. Every tab of the page (the Mingo AI Chat tab, guardrails and Device Guardrails
 * included) saves the tenant's settings, which the backend guards with Settings Manage (RBAC): without it both are drawn
 * disabled with the reason.
 */
export function useAiSettingsActions({
  isEditMode,
  onEdit,
  onSave,
  isSaving = false,
  isSaveDisabled = false,
  needsEveryCustomer = false,
}: UseAiSettingsActionsArgs): PageActionButton[] {
  const manageSettings = usePermissionRequirement('SETTINGS_MANAGE');
  const manageDefault = useEveryCustomerRequirement('SETTINGS_MANAGE');
  const manage = needsEveryCustomer ? manageDefault : manageSettings;
  return useMemo<PageActionButton[]>(() => {
    if (!isEditMode) {
      return [
        {
          label: 'Edit Settings',
          variant: 'outline',
          icon: <PenEditIcon className="h-5 w-5 text-ods-text-secondary" />,
          onClick: onEdit,
          requires: manage,
        },
      ];
    }

    return [
      {
        label: isSaving ? 'Saving...' : 'Save Settings',
        variant: 'accent',
        onClick: onSave,
        disabled: isSaving || isSaveDisabled,
        loading: isSaving,
        requires: manage,
      },
    ];
  }, [isEditMode, onEdit, onSave, isSaving, isSaveDisabled, manage]);
}
