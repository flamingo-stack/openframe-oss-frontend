'use client';

import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { drawsNewForm } from '@/lib/feature-flags';
import { useRemoteAccessApprovalGate } from './use-remote-access-approval-gate';

/**
 * The remote access permission selector belongs to the next remote access cut (v2): it needs the approval flow flag
 * AND the v2 flag, so it stays hidden where only v1 is enabled. `shown`: the selector has its place, in its loading
 * form while the flags load where they are on (SaaS); `on`: both answered on, so a choice is offered and sent.
 */
export function useRemoteAccessPermissionGate(): { shown: boolean; on: boolean } {
  const gates = [useRemoteAccessApprovalGate(), useFeatureFlagGate('remote-access-v2')];
  return { shown: gates.every(drawsNewForm), on: gates.every(gate => gate === 'on') };
}
