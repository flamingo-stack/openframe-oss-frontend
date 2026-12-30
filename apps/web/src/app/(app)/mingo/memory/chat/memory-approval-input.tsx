'use client';

import type {
  ApprovalInputEditorProps,
  ApprovalInputState,
} from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { approvalApproversQuery, approvalNeededFrom } from '@/app/components/approvals/approval-approvers';
import { useIsRoleRefusal } from '@/app/components/approvals/use-approval-failure-toast';
import { useMingoApprovalRefusalStore } from '../../stores/mingo-approval-refusal-store';
import { FORGET_MEMORY_TOOL, isStaleRememberPreview, memoryChatQueryKeys } from '../api/memory-chat-api';
import { MemoryRefusalAlert } from '../components/memory-refusal-alert';
import { memoryApprovalRefusalText } from '../utils/memory-presentation';
import { ForgetApprovalEditor } from './forget-approval-editor';
import { RememberApprovalEditor } from './remember-approval-editor';

/**
 * A Remember or Forget card's editor, and under it why the server refused its last Approve: the card goes back to
 * waiting and the toast is gone in seconds, so the approver would see the same buttons with no reason. The refusal is
 * about the answer that was sent: it goes once the approver changes it, and with the next Approve. A refusal of the
 * approver's own role reads as it does in the toast: who has to approve. A stale preview stays
 * visible while checking, until a fresh preview replaces the refused one.
 */
export function MemoryApprovalInput(props: ApprovalInputEditorProps) {
  const { approvalRequestId, call, onChange } = props;
  const refusal = useMingoApprovalRefusalStore(state => state.refusals[approvalRequestId]);
  const isRoleRefusal = useIsRoleRefusal();
  const queryClient = useQueryClient();
  const refreshedRefusal = useRef<Error | null>(null);
  // What the editor would send now, and what it would send when the refusal came (the fields are locked while an
  // Approve is on its way, so that is what was sent).
  const [inputKey, setInputKey] = useState('null');
  const [refused, setRefused] = useState<{ error: Error; inputKey: string } | null>(null);
  if (refusal && refused?.error !== refusal) setRefused({ error: refusal, inputKey });
  const forget = call.toolName === FORGET_MEMORY_TOOL;
  const stalePreview = !forget && isStaleRememberPreview(refusal);
  const forward = useCallback(
    (state: ApprovalInputState) => {
      const awaitingFreshPreview = stalePreview && !state.ready;
      if (!awaitingFreshPreview) setInputKey(JSON.stringify(state.input ?? null));
      onChange(state);
    },
    [onChange, stalePreview],
  );

  useEffect(() => {
    const shouldRefreshPreview = stalePreview && refreshedRefusal.current !== refusal;
    if (!shouldRefreshPreview) return;
    refreshedRefusal.current = refusal;
    void queryClient.invalidateQueries(
      { queryKey: memoryChatQueryKeys.rememberPreviewForCall(approvalRequestId, call.toolExecutionRequestId) },
      { cancelRefetch: false },
    );
  }, [approvalRequestId, call.toolExecutionRequestId, queryClient, refusal, stalePreview]);

  const sameAnswer = refused?.error === refusal && refused?.inputKey === inputKey;
  const shown = sameAnswer ? refusal : null;
  const byRole = shown !== null && isRoleRefusal(true, shown);
  const { data: approvers = [] } = useQuery({ ...approvalApproversQuery(approvalRequestId), enabled: byRole });
  return (
    <div className="grid grid-cols-1 gap-[var(--spacing-system-s)]">
      {forget ? (
        <ForgetApprovalEditor {...props} onChange={forward} />
      ) : (
        <RememberApprovalEditor {...props} onChange={forward} />
      )}
      {shown ? (
        <MemoryRefusalAlert
          message={memoryApprovalRefusalText(
            shown,
            forget ? 'forget' : 'remember',
            byRole ? approvalNeededFrom(approvers) : undefined,
          )}
          variant={byRole ? 'warning' : 'error'}
        />
      ) : null}
    </div>
  );
}
