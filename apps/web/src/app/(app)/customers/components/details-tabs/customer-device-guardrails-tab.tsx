'use client';

import { InfoCircleIcon, PenEditIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Button,
  InertWhileLoading,
  TextHold,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { useRemoteAccessApprovalGate } from '@/app/(app)/devices/hooks/use-remote-access-approval-gate';
import { useOrganizationRemoteAccessPolicy } from '@/app/(app)/devices/hooks/use-remote-access-policy';
import { REMOTE_ACCESS_MODE_META } from '@/app/(app)/devices/types/remote-access';
import { InfoCell } from '@/app/components/shared/info-cell';
import { aiSettingsHref } from '@/lib/ai-settings-href';
import { routes } from '@/lib/routes';
import { useCustomerLockScreenMessage } from '../../hooks/use-customer-lock-screen-message';
import { DEVICE_GUARDRAIL_LABEL, DEVICE_GUARDRAIL_NAME } from '../../types/customer-device-guardrails.types';
import { DeviceGuardrailsLoadError } from '../device-guardrails-load-error';

interface CustomerDeviceGuardrailsTabProps {
  organizationId: string;
  /** Unread while the customer loads. */
  customerName?: string;
}

/**
 * "Customer Device Guardrails" tab on the customer details page (Figma 6192:308749): what applies to the customer's
 * devices, each value its own or the default, and a banner that says which. The remote access permission shows while
 * `remote-access-approval` is on, the lock screen message while `windows-mdm` is, and neither waits for the other or
 * fails with it. Read-only: the edit page's Device Guardrails tab changes them.
 */
export function CustomerDeviceGuardrailsTab({ organizationId, customerName }: CustomerDeviceGuardrailsTabProps) {
  const inScope = useLoadingScope();
  // Nothing is asked before the flag says on; the page's own read (the customer) runs beside these.
  const permissionGate = useRemoteAccessApprovalGate();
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
          showsPermission={showsPermission}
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
        // The cell keeps a value on one line; the lock screen message is read whole.
        value={
          value && (
            <span className="block whitespace-normal break-words">{isDefault ? `${value} (default)` : value}</span>
          )
        }
        loading={!value}
        skeletonWidth="w-40 max-w-full"
      />
    </div>
  );
}

const DEFAULTS_TITLE = 'Using Default Settings';
const DEFAULTS_TEXT = 'This customer follows guardrails defaults.';

/**
 * Says which of the guardrails are the customer's own, and leads to where they are changed. One row from `content-sm`:
 * a tablet's content is narrower than `content-md`, and its frame (Figma 6195:310427) keeps the button at the end.
 */
function GuardrailsBanner({
  organizationId,
  customerName,
  loading,
  own,
  showsPermission,
  total,
}: {
  organizationId: string;
  customerName: string;
  loading: boolean;
  /** The names of the guardrails the customer has its own value for. */
  own: readonly string[];
  showsPermission: boolean;
  /** How many guardrails the card shows. */
  total: number;
}) {
  const router = useRouter();
  const isCustom = own.length > 0;
  const customText = `${customerName} has its own ${own.join(' and ')}.${
    own.length < total ? ' Other device guardrails follow the defaults.' : ''
  }`;
  // The defaults page holds the permission alone: OpenFrame's lock screen text is fixed.
  const editsDefaults = !isCustom && showsPermission;
  const buttonLabel = editsDefaults ? 'Edit Default Guardrails' : 'Edit Guardrails';

  return (
    <div className="flex flex-col gap-[var(--spacing-system-m)] rounded-md border border-ods-border bg-ods-panel p-[var(--spacing-system-m)] content-sm:flex-row content-sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-[var(--spacing-system-m)]">
        <InfoCircleIcon className="size-4 shrink-0 text-ods-text-secondary content-sm:size-5" />
        <div className="flex min-w-0 flex-col gap-[var(--spacing-system-xxs)]">
          <p className="text-ods-text-primary text-h3">
            {loading ? <TextHold>{DEFAULTS_TITLE}</TextHold> : isCustom ? 'Custom settings' : DEFAULTS_TITLE}
          </p>
          <p className="break-words text-ods-text-secondary text-h6">
            {loading ? <TextHold>{DEFAULTS_TEXT}</TextHold> : isCustom ? customText : DEFAULTS_TEXT}
          </p>
        </div>
      </div>
      {/* What it says and where it leads follow from the values, so it is held with them. */}
      <InertWhileLoading loading={loading} className="contents">
        <Button
          variant="outline"
          onClick={() =>
            router.push(
              editsDefaults
                ? aiSettingsHref({ tab: 'device-guardrails', edit: true })
                : routes.customers.edit(organizationId, { tab: 'device-guardrails' }),
            )
          }
          leftIcon={editsDefaults ? <PenEditIcon className="size-5 text-ods-text-secondary" /> : undefined}
          className="w-full shrink-0 content-sm:w-auto"
        >
          {loading ? <TextHold>{buttonLabel}</TextHold> : buttonLabel}
        </Button>
      </InertWhileLoading>
    </div>
  );
}
