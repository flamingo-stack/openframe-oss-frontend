'use no memo';
'use client';

import { useState } from 'react';
import { useWatch } from 'react-hook-form';
import { DeleteOsPolicyModal } from './delete-os-policy-modal';
import { MoveDevicesModal } from './move-devices-modal';
import { OsPolicyBasicsFields } from './os-policy-basics-fields';
import { OsPolicyDevicePicker } from './os-policy-device-picker';
import { OsPolicyHeader } from './os-policy-header';
import { OsPolicyIncidentFields } from './os-policy-incident-fields';
import type { OsPolicyFormValues } from './os-policy-schema';
import { OsPolicyScopeFields } from './os-policy-scope-fields';
import { OsPolicyWindowFields } from './os-policy-window-fields';
import { useDeleteOsPolicy } from './use-delete-os-policy';
import { type OsPolicySave, useOsPolicyForm } from './use-os-policy-form';
import { useSaveOsPolicy } from './use-save-os-policy';

const NEW_POLICY_TITLE = 'New Policy';
const NO_MACHINES: readonly string[] = [];

interface OsPolicyFormProps {
  /** The stored policy's id; null for a new one. */
  policyId: string | null;
  initialValues: OsPolicyFormValues;
  initialMachineIds?: readonly string[];
  /** The stored policy is still loading: the real form, locked. */
  loading?: boolean;
}

/**
 * An auto-update policy's form (designs P2, P2b, P2c): its name and restart rules, when it installs, what happens when
 * an update goes wrong, which customers' new devices join it, and its devices. Saving goes back to Settings.
 */
export function OsPolicyForm({
  policyId,
  initialValues,
  initialMachineIds = NO_MACHINES,
  loading = false,
}: OsPolicyFormProps) {
  const saving = useSaveOsPolicy(policyId);
  const deleting = useDeleteOsPolicy(policyId, initialValues.name);
  // The save that waits for the user's word on the devices it takes from other policies.
  const [asking, setAsking] = useState<OsPolicySave | null>(null);
  const { form, selection, submit, isLoadingAccess } = useOsPolicyForm(initialValues, initialMachineIds, next => {
    if (next.moved.length > 0) setAsking(next);
    else saving.save(next.values, next.devices);
  });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const name = useWatch({ control: form.control, name: 'name' });
  const busy = loading || isLoadingAccess || saving.saving || saving.leaving || deleting.deleting || deleting.leaving;
  const fields = { control: form.control, disabled: busy };

  // No <form>: the header's buttons sit inside and have no `type`, so Delete Policy and Back would submit (save) it.
  return (
    <div className="flex w-full flex-col gap-[var(--spacing-system-l)]">
      <OsPolicyHeader
        title={name.trim() || initialValues.name || NEW_POLICY_TITLE}
        loading={loading}
        saving={saving.saving}
        busy={busy}
        onSave={() => void submit()}
        onDelete={policyId ? () => setDeleteOpen(true) : null}
      />
      <OsPolicyBasicsFields {...fields} />
      <OsPolicyWindowFields {...fields} />
      <OsPolicyIncidentFields {...fields} />
      <OsPolicyScopeFields {...fields} conflict={saving.conflict} />
      <section className="flex flex-col gap-[var(--spacing-system-m)]">
        <h2 className="text-ods-text-primary text-h2">Device Selection</h2>
        <OsPolicyDevicePicker policyId={policyId} selection={selection} disabled={busy} />
      </section>
      <MoveDevicesModal
        devices={asking?.moved ?? null}
        policyName={asking?.values.name ?? ''}
        onClose={() => setAsking(null)}
        onConfirm={() => {
          if (asking) saving.save(asking.values, asking.devices);
          setAsking(null);
        }}
      />
      <DeleteOsPolicyModal
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        policyName={initialValues.name}
        onConfirm={deleting.remove}
        deleting={deleting.deleting}
      />
    </div>
  );
}
