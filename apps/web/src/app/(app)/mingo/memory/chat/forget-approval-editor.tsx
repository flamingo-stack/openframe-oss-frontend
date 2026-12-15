'use client';

import type { ApprovalInputEditorProps } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { Button, CheckboxBlock } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { formatDate } from '@/lib/format-date';
import {
  type ForgetCandidate,
  type ForgetCandidateStatus,
  fetchForgetApprovalPreview,
  memoryChatQueryKeys,
} from '../api/memory-chat-api';
import { actorName } from '../utils/memory-presentation';

/** Rows the list draws while the preview is read: a forget usually names one fact or two. */
const LOADING_ROWS = 2;

const UNAVAILABLE_NOTE: Record<Exclude<ForgetCandidateStatus, 'READY'>, string> = {
  STALE: 'Changed since Mingo proposed it: forget it on the Memory page',
  UNAVAILABLE: 'Already forgotten, or not yours to forget',
};

function candidateCaption(candidate: ForgetCandidate): string {
  if (candidate.status !== 'READY') return UNAVAILABLE_NOTE[candidate.status];
  const revision = candidate.revision;
  if (!revision) return '';
  const kind = revision.kind === 'NOTE' ? 'Note' : 'Rule';
  return [kind, actorName(revision.actor), formatDate(revision.recordedAt)].join(' · ');
}

/**
 * Which saved facts a forget approval removes: Mingo's proposals ticked, near matches unticked, a fact that changed or
 * is gone shown but locked. Approve waits for at least one ticked fact; its ids go out as `{ entryIds }`.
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
  const selected = candidates.flatMap(candidate => {
    const id = candidate.entry?.id;
    if (!id || candidate.status !== 'READY') return [];
    return (picked ? picked.includes(id) : candidate.suggested) ? [id] : [];
  });

  const failed = preview.isError || (preview.isSuccess && candidates.length === 0);
  const loaded = preview.isSuccess && !preview.isFetching;
  const args = call.toolCallArguments;
  const entries = args?.entries;
  const singleProposal = Array.isArray(entries)
    ? entries.length === 1
    : typeof args?.factId === 'string' && typeof args?.revisionId === 'string';
  const selectedKey = selected.join('\n');
  useEffect(() => {
    if (failed && !preview.isFetching && singleProposal) onChange({ ready: true });
    else if (loaded && selectedKey) onChange({ ready: true, input: { forget: { entryIds: selectedKey.split('\n') } } });
    // Still loading, or nothing ticked: the backend refuses an empty forget.
    else onChange({ ready: false });
  }, [failed, loaded, selectedKey, onChange, preview.isFetching, singleProposal]);

  if (failed) {
    return (
      <div className="flex items-center gap-[var(--spacing-system-xs)]">
        <p role="status" className="text-ods-text-secondary text-h6">
          {singleProposal ? 'Could not load the preview for this single fact.' : 'Could not load the facts to forget.'}
        </p>
        <Button
          type="button"
          variant="outline"
          size="compact"
          disabled={disabled || preview.isFetching}
          onClick={() => void preview.refetch()}
        >
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-[var(--spacing-system-xsf)]" aria-label="Facts to forget" role="group">
      <p className="text-ods-text-secondary text-h6">Forget these facts</p>
      {loaded
        ? candidates.map((candidate, index) => {
            const id = candidate.entry?.id;
            return (
              <CheckboxBlock
                key={id ?? candidate.revision?.id ?? `unavailable-${index}`}
                label={candidate.revision?.text ?? 'A saved fact'}
                description={[candidateCaption(candidate), candidate.reason].filter(Boolean).join(' · ')}
                checked={Boolean(id && selected.includes(id))}
                disabled={disabled || candidate.status !== 'READY' || !id}
                onCheckedChange={checked => {
                  if (id) setPicked(checked ? [...selected, id] : selected.filter(entryId => entryId !== id));
                }}
              />
            );
          })
        : Array.from({ length: LOADING_ROWS }, (_, index) => (
            <CheckboxBlock key={index} label={null} description={null} loading disabled />
          ))}
      {/* The promise the Memory page's Forget makes, so the chat and the page say the same (brief 5.11). */}
      <p className="text-ods-text-secondary text-h6">
        Forgotten facts stay in the history as true until today, and Mingo will not learn them again from older chats.
      </p>
    </div>
  );
}
