'use client';

import type { ApprovalInputEditorProps } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { CheckboxBlock } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { formatDate } from '@/lib/format-date';
import {
  type ForgetCandidate,
  type ForgetCandidateStatus,
  fetchForgetApprovalPreview,
  memoryChatQueryKeys,
} from '../api/memory-chat-api';

/** Rows the list draws while the preview is read: a forget usually names one fact or two. */
const LOADING_ROWS = 2;

const UNAVAILABLE_NOTE: Record<Exclude<ForgetCandidateStatus, 'READY'>, string> = {
  STALE: 'Changed since Mingo proposed it: forget it on the Memory page',
  UNAVAILABLE: 'Already forgotten, or not yours to forget',
};

function candidateCaption(candidate: ForgetCandidate): string {
  if (candidate.status !== 'READY') return UNAVAILABLE_NOTE[candidate.status];
  const kind = candidate.kind === 'NOTE' ? 'Note' : 'Rule';
  return candidate.recordedAt ? `${kind} · ${formatDate(candidate.recordedAt)}` : kind;
}

/**
 * Which saved facts a forget approval removes: Mingo's proposals ticked, near matches unticked, a fact that changed or
 * is gone shown but locked. Approve waits for at least one ticked fact; its ids go out as `{ factIds }`.
 */
export function ForgetApprovalEditor({ approvalRequestId, call, disabled, onChange }: ApprovalInputEditorProps) {
  const preview = useQuery({
    queryKey: memoryChatQueryKeys.forgetPreview(approvalRequestId),
    queryFn: ({ signal }) => fetchForgetApprovalPreview(approvalRequestId, signal),
    staleTime: Infinity,
  });
  const candidates =
    preview.data?.find(entry => entry.toolExecutionRequestId === call.toolExecutionRequestId)?.candidates ?? [];
  // `null`: untouched, the proposals as Mingo made them.
  const [picked, setPicked] = useState<string[] | null>(null);
  const selected =
    picked ?? candidates.filter(candidate => candidate.suggested && candidate.status === 'READY').map(c => c.factId);

  // A preview that failed, or named nothing for this call, leaves the approval as Mingo proposed it: the backend
  // forgets its own selection.
  const failed = preview.isError || (preview.isSuccess && candidates.length === 0);
  const loaded = preview.isSuccess;
  const selectedKey = selected.join('\n');
  useEffect(() => {
    if (failed) onChange({ ready: true });
    else if (loaded && selectedKey) onChange({ ready: true, input: { factIds: selectedKey.split('\n') } });
    // Still loading, or nothing ticked: the backend refuses an empty forget.
    else onChange({ ready: false });
  }, [failed, loaded, selectedKey, onChange]);

  if (failed) {
    return (
      <p className="text-ods-text-secondary text-h6">Could not load the facts. Approve forgets what Mingo named.</p>
    );
  }

  return (
    <div className="flex flex-col gap-[var(--spacing-system-xsf)]" aria-label="Facts to forget" role="group">
      <p className="text-ods-text-secondary text-h6">Forget these facts</p>
      {loaded
        ? candidates.map(candidate => (
            <CheckboxBlock
              key={candidate.factId}
              label={candidate.text ?? 'A saved fact'}
              description={candidateCaption(candidate)}
              checked={selected.includes(candidate.factId)}
              disabled={disabled || candidate.status !== 'READY'}
              onCheckedChange={checked =>
                setPicked(
                  checked ? [...selected, candidate.factId] : selected.filter(factId => factId !== candidate.factId),
                )
              }
            />
          ))
        : Array.from({ length: LOADING_ROWS }, (_, index) => (
            <CheckboxBlock key={index} label={null} description={null} loading disabled />
          ))}
    </div>
  );
}
