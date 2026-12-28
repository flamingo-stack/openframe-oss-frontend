'use client';
'use no memo';

import {
  type ActionRequirement,
  LoadingWhen,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { zodResolver } from '@hookform/resolvers/zod';
import { forwardRef, useId, useImperativeHandle } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  useOrganizationRemoteAccessPolicy,
  useSetOrganizationRemoteAccessMode,
  useTenantRemoteAccessPolicy,
} from '@/app/(app)/devices/hooks/use-remote-access-policy';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { usePermissionOrAdminGate } from '@/app/hooks/use-permission-gate';
import { getErrorMessage } from '@/lib/handle-api-error';
import { usePermissionGuardrailGate } from '../hooks/use-customer-device-guardrails-gate';
import {
  useCustomerLockScreenMessage,
  useSetCustomerLockScreenMessage,
} from '../hooks/use-customer-lock-screen-message';
import {
  CUSTOMER_PERMISSION_CHOICES,
  type CustomerDeviceGuardrailsFormValues,
  customerDeviceGuardrailsSchema,
  customerPermissionDescription,
  customerPermissionLabel,
  DEVICE_GUARDRAIL_LABEL,
  DEVICE_GUARDRAIL_NAME,
  TENANT_DEFAULT,
} from '../types/customer-device-guardrails.types';
import { DeviceGuardrailsLoadError } from './device-guardrails-load-error';

/** Imperative API the parent ("Save Customer") drives to persist this block. */
export interface CustomerDeviceGuardrailsHandle {
  /** Validates the lock screen message. Resolves false when the user must fix it first. */
  validate: () => Promise<boolean>;
  /** Persists what the user changed. Tries every change, then rejects naming the ones that failed. */
  commit: () => Promise<void>;
}

interface CustomerDeviceGuardrailsSettingsProps {
  organizationId: string;
  /**
   * What changing the permission needs: Settings Manage, which the backend checks (`usePermissionRequirement`, RBAC).
   * Unmet, its select is drawn disabled with the reason, and `commit()` leaves it as it is. The message is the
   * customer's: Customers Manage, which the page itself needs.
   */
  requires?: ActionRequirement;
}

/**
 * "Customer Device Guardrails" block on the customer edit page (Figma 6193:446): the customer's own remote access
 * permission, or the tenant's default, and the message its locked Windows PCs show. Each field has a gate of its own
 * (`usePermissionGuardrailGate`, `windows-mdm`) and loads, fails and saves apart from the other. No Save button of its
 * own: the page's "Save Customer" drives it through the ref.
 */
export const CustomerDeviceGuardrailsSettings = forwardRef<
  CustomerDeviceGuardrailsHandle,
  CustomerDeviceGuardrailsSettingsProps
>(function CustomerDeviceGuardrailsSettingsInner({ organizationId, requires }, ref) {
  const inScope = useLoadingScope();
  const messageHelpId = useId();
  const messageErrorId = useId();

  // Nothing is asked before the gate says on; the page's own read runs beside these.
  const permissionGate = usePermissionGuardrailGate();
  const tenant = useTenantRemoteAccessPolicy({ enabled: permissionGate === 'on' });
  const organization = useOrganizationRemoteAccessPolicy(organizationId, { enabled: permissionGate === 'on' });
  const { mutateAsync: setOrganizationMode } = useSetOrganizationRemoteAccessMode();

  const { lockScreen, ...messageRead } = useCustomerLockScreenMessage(organizationId);
  const setMessage = useSetCustomerLockScreenMessage();
  const canEditPermission = !isUnmet(requires);
  const canEditMessage = usePermissionOrAdminGate('CUSTOMERS_MANAGE') === 'allowed';

  // Until the flags answer the block draws the permission alone: its flag is on in every SaaS environment,
  // `windows-mdm` is not.
  const showsPermission = permissionGate !== 'off';
  const permissionLoading = inScope || tenant.isPending || organization.isPending;
  const permissionFailed = showsPermission && !permissionLoading && !(tenant.data && organization.data);
  const messageLoading = inScope || messageRead.isLoading;
  const messageFailed = !messageLoading && messageRead.hasFailed;

  // Undefined until read: a value that was never read is never written.
  const savedPermission = tenant.data && organization.data ? (organization.data.mode ?? TENANT_DEFAULT) : undefined;
  const savedMessage = lockScreen ? (lockScreen.message ?? '') : undefined;

  const form = useForm<CustomerDeviceGuardrailsFormValues>({
    resolver: zodResolver(customerDeviceGuardrailsSchema),
    mode: 'onChange',
    // `values`, not `defaultValues`: the form is mounted before the reads answer and takes each as it lands. A later
    // refetch keeps what the user has already changed (`keepDirtyValues`).
    values: { permission: savedPermission ?? TENANT_DEFAULT, lockScreenMessage: savedMessage ?? '' },
    resetOptions: { keepDirtyValues: true },
  });

  useImperativeHandle(ref, () => ({
    validate: () => form.trigger('lockScreenMessage'),
    commit: async () => {
      const values = form.getValues();
      const saves: { label: string; done: Promise<unknown> }[] = [];

      if (savedPermission !== undefined && canEditPermission && values.permission !== savedPermission) {
        const mode = values.permission === TENANT_DEFAULT ? null : values.permission;
        saves.push({ label: DEVICE_GUARDRAIL_LABEL.permission, done: setOrganizationMode({ organizationId, mode }) });
      }
      if (savedMessage !== undefined && canEditMessage && values.lockScreenMessage !== savedMessage) {
        const message = values.lockScreenMessage.trim() === '' ? null : values.lockScreenMessage;
        saves.push({
          label: DEVICE_GUARDRAIL_LABEL.lockScreenMessage,
          done: setMessage(organizationId, message),
        });
      }

      const results = await Promise.allSettled(saves.map(save => save.done));
      const failures = results.flatMap((result, index) =>
        result.status === 'rejected' ? [`${saves[index].label}: ${getErrorMessage(result.reason)}`] : [],
      );
      if (failures.length > 0) throw new Error(failures.join('\n'));
    },
  }));

  return (
    <div className="flex flex-col gap-[var(--spacing-system-m)]">
      {showsPermission && !permissionFailed && (
        <LoadingWhen loading={permissionLoading}>
          <Controller
            name="permission"
            control={form.control}
            render={({ field }) => (
              <RequirementTooltip requires={requires} className="w-full">
                <div className="w-full">
                  <Select value={field.value} onValueChange={field.onChange} disabled={!canEditPermission}>
                    <SelectTrigger
                      label={DEVICE_GUARDRAIL_LABEL.permission}
                      labelVariant="large"
                      aria-label={DEVICE_GUARDRAIL_LABEL.permission}
                    >
                      {/* Children override Radix's item mirror, so the closed trigger
                          reads the label straight from the choice, not from a mounted item. */}
                      <SelectValue>{customerPermissionLabel(field.value, tenant.data?.mode)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {CUSTOMER_PERMISSION_CHOICES.map(choice => (
                        <SelectItem key={choice} value={choice} description={customerPermissionDescription(choice)}>
                          {customerPermissionLabel(choice, tenant.data?.mode)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </RequirementTooltip>
            )}
          />
        </LoadingWhen>
      )}

      {messageRead.isOn && !messageFailed && (
        <LoadingWhen loading={messageLoading}>
          <Controller
            name="lockScreenMessage"
            control={form.control}
            render={({ field, fieldState }) => (
              <>
                {/* The error is a line of its own, not the field's `error`: that one hangs over the help text below. */}
                <Textarea
                  {...field}
                  label={DEVICE_GUARDRAIL_LABEL.lockScreenMessage}
                  labelVariant="large"
                  aria-label={DEVICE_GUARDRAIL_LABEL.lockScreenMessage}
                  aria-describedby={fieldState.error ? `${messageErrorId} ${messageHelpId}` : messageHelpId}
                  aria-invalid={!!fieldState.error}
                  invalid={!!fieldState.error}
                  disabled={!canEditMessage}
                />
                {fieldState.error && (
                  <p id={messageErrorId} role="alert" className="text-ods-error text-h6">
                    {fieldState.error.message}
                  </p>
                )}
                <p id={messageHelpId} className="text-ods-text-secondary text-h6">
                  Windows shows it on the BitLocker recovery screen when OpenFrame locks a device. Leave it empty to use
                  the default message.
                </p>
              </>
            )}
          />
        </LoadingWhen>
      )}

      <DeviceGuardrailsLoadError
        reads={[
          {
            name: DEVICE_GUARDRAIL_NAME.permission,
            hasFailed: permissionFailed,
            retry: () => {
              void tenant.refetch();
              void organization.refetch();
            },
          },
          { name: DEVICE_GUARDRAIL_NAME.lockScreenMessage, hasFailed: messageFailed, retry: messageRead.retry },
        ]}
      />
    </div>
  );
});
