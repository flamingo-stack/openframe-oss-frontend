'use client';

import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { useFeatureWithView } from '@/app/hooks/use-permission-gate';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { useRemoteAccessApprovalGate } from './use-remote-access-approval-gate';

/**
 * The gate for the session recordings surfaces (the device's Remote Sessions
 * tab and the recording page): the `session-recordings` flag on top of the
 * remote access feature itself, so recordings can stay off where remote
 * access is already on. With roles on, also View on Remote sessions, which
 * every one of their reads needs (RBAC, CU-17tkuw6b73x).
 */
export function useSessionRecordingsGate(): FeatureFlagGate {
  const remoteAccess = useFeatureWithView(useRemoteAccessApprovalGate(), 'REMOTE_SESSIONS_VIEW');
  const recordings = useFeatureFlagGate('session-recordings');
  if (remoteAccess === 'off' || recordings === 'off') return 'off';
  if (remoteAccess === 'loading' || recordings === 'loading') return 'loading';
  return 'on';
}
