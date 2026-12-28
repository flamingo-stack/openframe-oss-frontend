'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useOrganizationRemoteAccessPolicy } from '@/app/(app)/devices/hooks/use-remote-access-policy';
import { REMOTE_ACCESS_MODE_META } from '@/app/(app)/devices/types/remote-access';
import { InfoCell } from '@/app/components/shared/info-cell';
import { usePermissionGuardrailGate } from '../../hooks/use-customer-device-guardrails-gate';
import { useCustomerLockScreenMessage } from '../../hooks/use-customer-lock-screen-message';
import { DEVICE_GUARDRAIL_LABEL, DEVICE_GUARDRAIL_NAME } from '../../types/customer-device-guardrails.types';
import { DeviceGuardrailsLoadError } from '../device-guardrails-load-error';
import { GuardrailsBanner } from './device-guardrails-banner';

interface CustomerDeviceGuardrailsTabProps {
  organizationId: string;
  /** Unread while the customer loads. */
  customerName?: string;
}

/**
 * "Customer Device Guardrails" tab on the customer details page (Figma 6192:308749): what applies to the customer's
 * devices, each value its own or the default, and a banner that says which. The remote access permission shows behind
 * `usePermissionGuardrailGate`, the lock screen message while `windows-mdm` is on, and neither waits for the other or
 * fails with it. Read-only: the edit page's Device Guardrails tab changes them.
 */
export function CustomerDeviceGuardrailsTab({ organizationId, customerName }: CustomerDeviceGuardrailsTabProps) {
  const inScope = useLoadingScope();
  // Nothing is asked before the gate says on; the page's own read (the customer) runs beside these.
  const permissionGate = usePermissionGuardrailGate();
  const policy = useOrganizationRemoteAccessPolicy(organizationId, { enabled: permissionGate === 'on' });
  const { lockScreen, ...messageRead } = useCustomerLockScreenMessage(organizationId);

  // Until the flags answer the tab draws the permission alone: its flag is on in every SaaS environment, `windows-mdm`
  // is not.
  const showsPermission = permissionGate !== 'off';
  const permission = inScope ? undefined : policy.data;
  const permissionFailed = showsPermission && !inScope && !policy.isPending && !policy.data;
  const message = inScope ? null : lockScreen;
  const messageFailed = !inScope && messageRead.hasFailed;

  // The banner speaks for every value on the card, so it waits for all of them and is left out when one is missing.
  const allRead = (!showsPermission || !!permission) && (!messageRead.isOn || !!message);
  const anyFailed = permissionFailed || messageFailed;

  return (
    <div className="flex flex-col gap-[var(--spacing-system-m)]">
      {!anyFailed && (
        <GuardrailsBanner
          organizationId={organizationId}
          customerName={customerName || 'This customer'}
          loading={!allRead}
          own={[
            ...(permission?.mode ? [DEVICE_GUARDRAIL_NAME.permission] : []),
            ...(message?.message ? [DEVICE_GUARDRAIL_NAME.lockScreenMessage] : []),
          ]}
          showsMessage={messageRead.isOn}
          total={Number(showsPermission) + Number(messageRead.isOn)}
        />
      )}

      {((showsPermission && !permissionFailed) || (messageRead.isOn && !messageFailed)) && (
        <div className="divide-y divide-ods-border rounded-md border border-ods-border bg-ods-card">
          {showsPermission && !permissionFailed && (
            <GuardrailRow
              label={DEVICE_GUARDRAIL_LABEL.permission}
              value={permission && REMOTE_ACCESS_MODE_META[permission.effectiveMode].label}
              isDefault={permission?.mode === null}
            />
          )}
          {messageRead.isOn && !messageFailed && (
            <GuardrailRow
              label={DEVICE_GUARDRAIL_LABEL.lockScreenMessage}
              value={message?.effectiveMessage}
              isDefault={message?.message === null}
            />
          )}
        </div>
      )}

      <DeviceGuardrailsLoadError
        reads={[
          { name: DEVICE_GUARDRAIL_NAME.permission, hasFailed: permissionFailed, retry: () => void policy.refetch() },
          { name: DEVICE_GUARDRAIL_NAME.lockScreenMessage, hasFailed: messageFailed, retry: messageRead.retry },
        ]}
      />
    </div>
  );
}

/** One guardrail's value over its name; with no value yet, a bar. */
function GuardrailRow({ label, value, isDefault }: { label: string; value: string | undefined; isDefault: boolean }) {
  return (
    <div className="flex min-h-16 items-center p-[var(--spacing-system-xsf)]">
      <InfoCell
        label={label}
        // The cell keeps a value on one line; the lock screen message is read whole, with its line breaks.
        value={
          value && (
            <span className="block whitespace-pre-wrap break-words">{isDefault ? `${value} (default)` : value}</span>
          )
        }
        loading={!value}
        skeletonWidth="w-40 max-w-full"
      />
    </div>
  );
}
