'use client';

import {
  type ActionRequirement,
  LoadError,
  LoadingWhen,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { forwardRef, useImperativeHandle, useState } from 'react';
import { useRemoteAccessApprovalGate } from '@/app/(app)/devices/hooks/use-remote-access-approval-gate';
import {
  useOrganizationRemoteAccessPolicy,
  useSetOrganizationRemoteAccessMode,
  useTenantRemoteAccessPolicy,
} from '@/app/(app)/devices/hooks/use-remote-access-policy';
import {
  REMOTE_ACCESS_MODE_META,
  REMOTE_ACCESS_MODES,
  type RemoteAccessMode,
} from '@/app/(app)/devices/types/remote-access';
import { isUnmet } from '@/app/components/access/requirement-tooltip';
import { PolicyValueCard } from '@/app/components/shared/policy-value-card';
import { aiSettingsHref } from '@/lib/ai-settings-href';
import { CustomerDefaultToggle } from './customer-default-toggle';

export interface CustomerDeviceGuardrailsHandle {
  /** Persist the selection; the parent "Save Customer" drives this. */
  commit: () => Promise<void>;
}

interface CustomerDeviceGuardrailsSettingsProps {
  organizationId: string;
  /**
   * What changing the permission needs: Settings Manage, which the backend checks (`usePermissionRequirement`, RBAC).
   * Unmet, the toggle, "Edit Default Guardrails" and the select are drawn disabled with the reason, and `commit()`
   * writes nothing.
   */
  requires?: ActionRequirement;
}

/**
 * "Customer Device Guardrails" block on the customer edit page
 * (mockups 505-13898 / 505-13814): the per-organization remote
 * access permission override. Follows the AI guardrails block pattern - a
 * "use default" checkbox with the mode select underneath, no Save button of
 * its own; the page-level "Save Customer" calls `commit()` through the ref.
 */
export const CustomerDeviceGuardrailsSettings = forwardRef<
  CustomerDeviceGuardrailsHandle,
  CustomerDeviceGuardrailsSettingsProps
>(function CustomerDeviceGuardrailsSettingsInner({ organizationId, requires }, ref) {
  const inScope = useLoadingScope();
  // Nothing is asked before the flag answers (the hosts draw this block only where it is not off); the page's own
  // read runs beside these.
  const flagAnswered = useRemoteAccessApprovalGate() !== 'loading';
  const tenant = useTenantRemoteAccessPolicy({ enabled: flagAnswered });
  const organization = useOrganizationRemoteAccessPolicy(organizationId, { enabled: flagAnswered });
  const { mutateAsync: setOrganizationMode } = useSetOrganizationRemoteAccessMode();

  // null until the user touches the controls; the server value renders
  // underneath so a background refetch can't overwrite an in-progress choice.
  const [choice, setChoice] = useState<{ useDefault: boolean; mode: RemoteAccessMode } | null>(null);
  const readOnly = isUnmet(requires);

  // isPending, not isLoading: the queries wait for the feature flags to answer, and that wait is loading too.
  const isLoading = inScope || tenant.isPending || organization.isPending;
  const savedMode = organization.data?.mode ?? null;
  const tenantMode = tenant.data?.mode ?? 'APPROVAL_REQUIRED';

  const useDefault = choice ? choice.useDefault : savedMode === null;
  const selectedMode: RemoteAccessMode = choice ? choice.mode : (savedMode ?? tenantMode);

  useImperativeHandle(ref, () => ({
    commit: async () => {
      if (!choice || isLoading || readOnly) return; // untouched or read-only - nothing to persist
      const next = choice.useDefault ? null : choice.mode;
      if (next === savedMode) return;
      await setOrganizationMode({ organizationId, mode: next });
    },
  }));

  // While the policies load the block draws itself in a loading scope: the checkbox block's copy for real and its box
  // a skeleton, the default branch below it (most customers use the default), and the default permission card with
  // its label and the mode as a bar.
  if (!isLoading && (tenant.error || organization.error)) {
    return (
      <LoadError
        message="Couldn't load customer device guardrails. The service may be temporarily unavailable."
        onRetry={() => {
          void tenant.refetch();
          void organization.refetch();
        }}
      />
    );
  }

  return (
    <LoadingWhen loading={isLoading}>
      <div className="flex flex-col gap-[var(--spacing-system-l)]">
        <CustomerDefaultToggle
          id="use-default-device-guardrails"
          label="Use the default device guardrails"
          description="Inherits all guardrail settings from your global configuration."
          checked={useDefault}
          onCheckedChange={checked => setChoice({ useDefault: checked, mode: selectedMode })}
          editLabel="Edit Default Guardrails"
          editHref={aiSettingsHref({ tab: 'device-guardrails', edit: true })}
          requires={requires}
        />

        {useDefault ? (
          <PolicyValueCard
            label="Default Remote Access Permission"
            value={isLoading ? undefined : REMOTE_ACCESS_MODE_META[tenantMode].label}
            muted
          />
        ) : (
          <div className="content-md:w-1/2">
            <Select
              value={selectedMode}
              onValueChange={value => setChoice({ useDefault: false, mode: value as RemoteAccessMode })}
              disabled={readOnly}
            >
              <SelectTrigger label="Default Remote Access Permission" labelVariant="large">
                {/* Children override Radix's item mirror, so the closed trigger
                    reads the label straight from the mode, not from a mounted item. */}
                <SelectValue>{REMOTE_ACCESS_MODE_META[selectedMode].label}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {REMOTE_ACCESS_MODES.map(mode => (
                  <SelectItem key={mode} value={mode} description={REMOTE_ACCESS_MODE_META[mode].description}>
                    {REMOTE_ACCESS_MODE_META[mode].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
    </LoadingWhen>
  );
});
