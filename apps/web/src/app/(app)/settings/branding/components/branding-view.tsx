'use client';

import { PenEditIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionRequirement,
  LoadError,
  LoadingWhen,
  type PageActionButton,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { notFound } from 'next/navigation';
import { type EditAccess, useEditAccess } from '@/app/hooks/use-edit-access';
import { useEveryCustomerRequirement } from '@/app/hooks/use-every-customer-requirement';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { loadErrorProps } from '@/lib/query-state';
import { AiSettingsLayout } from '../../ai-settings/components/ai-settings-layout';
import { useClientView } from '../../ai-settings/hooks/use-client-view';
import { useBranding } from '../hooks/use-branding';
import { type BrandingDraft, useBrandingDraft } from '../hooks/use-branding-draft';
import { BrandingEditor } from './branding-editor';
import { BrandingOverview } from './branding-overview';

/**
 * Settings › Branding: the MSP's name, color and icons on the Fae desktop app of every customer. Changing them needs
 * Settings Manage and every customer (RBAC): without either Edit Settings is disabled with the reason; with roles off
 * only an admin has it.
 */
export function BrandingView() {
  const gate = useFeatureFlagGate('branding-settings');
  if (gate === 'off') notFound();

  const { branding, ...brandingQuery } = useBranding({ enabled: gate === 'on' });
  const { view, ...viewQuery } = useClientView(null, { enabled: gate === 'on' });
  const draft = useBrandingDraft(branding, view);
  const edit = { ...useEditAccess('SETTINGS_MANAGE'), requires: useEveryCustomerRequirement('SETTINGS_MANAGE') };

  // Both reads or no form: one seeded from a missing answer would save OpenFrame's values over the tenant's own.
  const loading = !brandingQuery.hasData || !viewQuery.hasData;
  const isOffline = brandingQuery.isOffline || viewQuery.isOffline;
  if (isOffline || brandingQuery.error || viewQuery.error) {
    const retry = () => {
      void brandingQuery.refetch();
      void viewQuery.refetch();
    };
    return (
      <AiSettingsLayout title="Branding">
        <LoadError {...loadErrorProps(isOffline, "Couldn't load the branding.", retry)} />
      </AiSettingsLayout>
    );
  }

  return (
    <AiSettingsLayout
      title="Branding"
      actions={edit.shown ? brandingActions(draft, loading, edit) : undefined}
      mobileBottomActions={draft.isEditing}
    >
      <LoadingWhen loading={loading}>
        {draft.isEditing ? (
          <BrandingEditor draft={draft} view={view} />
        ) : (
          <BrandingOverview brand={draft.preview} view={view} isOpenFrame={draft.isOpenFrame} />
        )}
      </LoadingWhen>
    </AiSettingsLayout>
  );
}

/** A requirement, not a `tooltip`: that one never opens on a disabled button. */
const SOMETHING_CHANGED: ActionRequirement = { met: false, reason: 'Nothing changed, so there is nothing to save' };

function brandingActions(draft: BrandingDraft, loading: boolean, edit: EditAccess): PageActionButton[] {
  if (!draft.isEditing) {
    return [
      {
        label: 'Edit Settings',
        variant: 'outline',
        icon: <PenEditIcon className="size-5 text-ods-text-secondary" />,
        onClick: draft.startEditing,
        disabled: loading || edit.pending,
        requires: edit.requires,
      },
    ];
  }
  return [
    { label: 'Cancel', variant: 'outline', onClick: draft.cancel, disabled: draft.isSaving },
    {
      label: draft.isSaving ? 'Saving...' : 'Save Settings',
      variant: 'accent',
      onClick: () => void draft.submit(),
      disabled: !draft.canSave,
      loading: draft.isSaving,
      requires: edit.requires.met && draft.hasNothingToSave ? SOMETHING_CHANGED : edit.requires,
    },
  ];
}
