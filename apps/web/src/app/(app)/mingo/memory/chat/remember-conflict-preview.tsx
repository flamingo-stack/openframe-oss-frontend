'use client';

import { Alert, Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { formatCount } from '@/lib/format-number';
import type { MemoryScopeKind } from '../api/memory-api';
import type { RememberApprovalPreview, RememberRuleConflict } from '../api/memory-chat-api';
import { scopeLabel } from '../utils/memory-presentation';

function ruleLayer(scope: MemoryScopeKind): string {
  return scope === 'CUSTOMER' ? 'Customer' : scopeLabel(scope);
}

function precedenceText(conflict: RememberRuleConflict, proposedScope: MemoryScopeKind) {
  switch (conflict.effectiveRule) {
    case 'PROPOSED':
      return `The proposed ${ruleLayer(proposedScope)} rule will apply where both rules match.`;
    case 'EXISTING':
      return `The saved ${ruleLayer(conflict.scopeKind)} rule will apply where both rules match.`;
    default:
      return null;
  }
}

export function ReplacedWording({ previousText }: { previousText?: string | null }) {
  if (!previousText) return null;
  return (
    <div className="flex flex-col gap-[var(--spacing-system-xxs)] text-h6">
      <p className="text-ods-text-secondary">Replaces the rule&apos;s current wording</p>
      <p className="whitespace-pre-wrap break-words text-ods-text-primary">{previousText}</p>
    </div>
  );
}

export function RememberConflictPreview({
  preview,
  checking,
  proposedScope,
  onRetry,
}: {
  preview: RememberApprovalPreview | null | undefined;
  checking: boolean;
  proposedScope: MemoryScopeKind;
  onRetry?: () => void;
}) {
  if (checking) {
    return <p className="text-ods-text-secondary text-h6">Checking for conflicting rules…</p>;
  }
  const unavailable = !preview?.conflictStatus || preview.conflictStatus === 'UNAVAILABLE';
  if (unavailable) {
    return (
      <div className="flex items-center gap-[var(--spacing-system-xs)]">
        <p className="text-ods-warning text-h6">Could not check for conflicting rules.</p>
        {onRetry && (
          <Button type="button" variant="outline" size="compact" onClick={onRetry}>
            Try Again
          </Button>
        )}
      </div>
    );
  }

  const { conflictStatus, previousText, checkedRuleCount, conflicts } = preview;
  const showPreviousText = conflictStatus === 'CLEAR' && previousText;
  if (showPreviousText) return <ReplacedWording previousText={previousText} />;
  if (conflictStatus === 'CLEAR') {
    const coverage =
      checkedRuleCount == null
        ? ''
        : ` across ${formatCount(checkedRuleCount)} checked ${checkedRuleCount === 1 ? 'rule' : 'rules'}`;
    return <p className="text-ods-text-secondary text-h6">No conflicts found{coverage}.</p>;
  }

  const replacing = conflictStatus === 'REPLACEMENT';
  return (
    <div className="flex flex-col gap-[var(--spacing-system-xs)]">
      {!replacing && <ReplacedWording previousText={previousText} />}
      <Alert
        variant="warning"
        className="flex flex-col gap-[var(--spacing-system-xs)] p-[var(--spacing-system-s)] text-h6"
      >
        <p className="font-semibold">{conflicts.length === 1 ? 'Conflicts with a saved rule' : 'Conflicting rules'}</p>
        {conflicts.map((conflict, index) => {
          const winner = conflictStatus === 'CONFLICT' ? precedenceText(conflict, proposedScope) : null;
          return (
            <div
              key={`${conflict.scopeKind}-${conflict.text}-${index}`}
              className="flex flex-col gap-[var(--spacing-system-xxs)]"
            >
              <p className="whitespace-pre-wrap break-words">
                <span className="font-semibold">{ruleLayer(conflict.scopeKind)}</span> · {conflict.text}
              </p>
              {winner && <p className="font-semibold">{winner}</p>}
            </div>
          );
        })}
        {replacing && (
          <>
            {conflicts.length === 0 && <ReplacedWording previousText={previousText} />}
            <p>
              <strong>Approving replaces this rule.</strong> The previous version stays in History.
            </p>
            <p>To keep the existing rule, edit the draft above to resolve the conflict.</p>
          </>
        )}
        {conflictStatus === 'CONFLICT' && <p>The conflicting rules stay active wherever they still apply.</p>}
        {conflictStatus === 'BLOCKED' && <p>Edit the draft above to resolve these conflicts before approving.</p>}
      </Alert>
    </div>
  );
}
