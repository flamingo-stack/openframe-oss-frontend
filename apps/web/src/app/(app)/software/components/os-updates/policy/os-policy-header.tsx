'use client';

import { TitleBlock } from '@flamingo-stack/openframe-frontend-core';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';
import { OS_SETTINGS_TITLE } from '../shared/os-column-parents';

interface OsPolicyHeaderProps {
  title: string;
  /** The stored policy is still loading: the title is a bar, the actions locked. */
  loading: boolean;
  saving: boolean;
  /** Anything in flight: the actions are locked. */
  busy: boolean;
  onSave: () => void;
  /** Null for a policy not stored yet: nothing to delete. */
  onDelete: (() => void) | null;
}

/**
 * The policy form's title (design P2): back to Settings, Save, and Delete Policy beside it on a stored policy.
 * `primary-buttons` draws no "…" menu, so Delete is a button of its own; on a phone both sit in the bottom bar.
 */
export function OsPolicyHeader({ title, loading, saving, busy, onSave, onDelete }: OsPolicyHeaderProps) {
  const handleBack = useSafeBack(routes.software.osSettings);
  return (
    <TitleBlock
      title={title}
      loading={loading}
      subtitle="Windows updates for the devices you pick."
      backButton={{ label: OS_SETTINGS_TITLE, onClick: handleBack }}
      actions={[
        ...(onDelete && !loading
          ? [{ label: 'Delete Policy', variant: 'outline' as const, onClick: onDelete, disabled: busy }]
          : []),
        { label: 'Save', variant: 'accent', onClick: onSave, loading: saving, disabled: busy },
      ]}
      actionsVariant="primary-buttons"
    />
  );
}
