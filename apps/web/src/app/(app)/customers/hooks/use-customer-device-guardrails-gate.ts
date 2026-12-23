'use client';

import { useRemoteAccessApprovalGate } from '@/app/(app)/devices/hooks/use-remote-access-approval-gate';
import { useWindowsMdmGate } from '@/app/(app)/devices/mdm/hooks/use-windows-mdm-gate';
import { useFeatureWithView } from '@/app/hooks/use-permission-gate';
import type { FeatureFlagGate } from '@/lib/feature-flags';

/**
 * The remote access permission among a customer's device guardrails: its flag, for a person with View on Remote
 * sessions, which its read needs (RBAC). The lock screen message needs no more than the customer's page.
 */
export function usePermissionGuardrailGate(): FeatureFlagGate {
  return useFeatureWithView(useRemoteAccessApprovalGate(), 'REMOTE_SESSIONS_VIEW');
}

/**
 * Whether a customer has Device Guardrails here. The section holds two settings behind flags of their own, the remote
 * access permission (`usePermissionGuardrailGate`) and the lock screen message (`windows-mdm`): either one opens it.
 */
export function useCustomerDeviceGuardrailsGate(): FeatureFlagGate {
  const gates = [usePermissionGuardrailGate(), useWindowsMdmGate()];
  if (gates.includes('on')) return 'on';
  return gates.includes('loading') ? 'loading' : 'off';
}
