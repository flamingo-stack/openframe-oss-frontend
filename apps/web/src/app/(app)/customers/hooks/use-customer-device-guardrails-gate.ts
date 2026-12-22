'use client';

import { useRemoteAccessApprovalGate } from '@/app/(app)/devices/hooks/use-remote-access-approval-gate';
import { useWindowsMdmGate } from '@/app/(app)/devices/mdm/hooks/use-windows-mdm-gate';
import type { FeatureFlagGate } from '@/lib/feature-flags';

/**
 * Whether a customer has Device Guardrails here. The section holds two settings behind flags of their own, the remote
 * access permission (`remote-access-approval`) and the lock screen message (`windows-mdm`): either one opens it.
 */
export function useCustomerDeviceGuardrailsGate(): FeatureFlagGate {
  const gates = [useRemoteAccessApprovalGate(), useWindowsMdmGate()];
  if (gates.includes('on')) return 'on';
  return gates.includes('loading') ? 'loading' : 'off';
}
