'use no memo';
'use client';

import { useState } from 'react';
import { useWatch } from 'react-hook-form';
import { DeleteOsPolicyModal } from './delete-os-policy-modal';
import { OsPolicyBasicsFields } from './os-policy-basics-fields';
import { OsPolicyDevicePicker } from './os-policy-device-picker';
import { OsPolicyHeader } from './os-policy-header';
import { OsPolicyIncidentFields } from './os-policy-incident-fields';
import type { OsPolicyFormValues } from './os-policy-schema';
import { OsPolicyScopeFields } from './os-policy-scope-fields';
import { OsPolicyWindowFields } from './os-policy-window-fields';
import { useDeleteOsPolicy } from './use-delete-os-policy';
import { useOsPolicyForm } from './use-os-policy-form';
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
  const { form, machineIds, setMachineIds, submit } = useOsPolicyForm(initialValues, initialMachineIds, saving.save);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const name = useWatch({ control: form.control, name: 'name' });
  const busy = loading || saving.saving || saving.leaving || deleting.deleting || deleting.leaving;
  const fields = { control: form.control, disabled: busy };

  return (
    <form className="flex w-full flex-col gap-[var(--spacing-system-l)]" onSubmit={submit} noValidate>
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
        <OsPolicyDevicePicker
          policyId={policyId}
          selected={machineIds}
          onSelectionChange={setMachineIds}
          disabled={busy}
        />
      </section>
      <DeleteOsPolicyModal
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        policyName={initialValues.name}
        onConfirm={deleting.remove}
        deleting={deleting.deleting}
      />
    </form>
  );
}
