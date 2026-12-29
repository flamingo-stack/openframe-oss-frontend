'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { Alert, Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { formatCount } from '@/lib/format-number';
import { pluralNoun } from '@/lib/pluralize';
import type { MemoryScopeKind } from '../api/memory-api';
import type { RememberApprovalPreview, RememberRuleConflict } from '../api/memory-chat-api';
import { scopeLabel } from '../utils/memory-presentation';
import { ReplacedWording } from './replaced-wording';
import { replacementTarget } from './replacement-target';

function ruleLayer(scope: MemoryScopeKind): string {
  return scope === 'CUSTOMER' ? 'Customer' : scopeLabel(scope);
}

function precedenceText(conflict: RememberRuleConflict, proposedScope: MemoryScopeKind) {
  switch (conflict.effectiveRule) {
    case 'PROPOSED':
      return `The proposed ${ruleLayer(proposedScope)} rule will apply where both rules match.`;
    case 'EXISTING':
      return `The saved ${ruleLayer(conflict.scope.kind)} rule will apply where both rules match.`;
    default:
      return null;
  }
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
    return (
      <div aria-busy="true" aria-label="Checking rule conflicts">
        <TextLineSkeleton type="h6" className="w-3/4" />
      </div>
    );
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

  const { conflictStatus, previousText, checkedRuleCount, checkedRuleCounts, conflicts } = preview;
  if (conflictStatus === 'LIMIT_EXCEEDED') {
    return (
      <p className="text-ods-warning text-h6">
        Too many rules to check. Narrow the scope of the draft before approving.
      </p>
    );
  }
  if (conflictStatus === 'CLEAR') {
    const coverage =
      checkedRuleCount == null
        ? ''
        : ` across ${formatCount(checkedRuleCount)} checked ${pluralNoun(checkedRuleCount, 'rule')}`;
    const breakdown = Object.entries(checkedRuleCounts ?? {})
      .filter(([, count]) => count > 0)
      .map(([layer, count]) => `${formatCount(count)} ${layer}`)
      .join(' · ');
    return (
      <>
        <ReplacedWording previousText={previousText} />
        <p className="text-ods-text-secondary text-h6">
          No conflicts found{coverage}.{breakdown && ' ' + breakdown}
        </p>
      </>
    );
  }

  const replacing = conflictStatus === 'REPLACEMENT';
  const target = replacing ? replacementTarget(preview) : null;
  return (
    <div className="grid grid-cols-1 gap-[var(--spacing-system-xs)]">
      {!replacing && <ReplacedWording previousText={previousText} />}
      {/* The editor's polite live region announces it; the Alert's own role would say it twice. */}
      <Alert
        role={undefined}
        variant="warning"
        className="grid grid-cols-1 gap-[var(--spacing-system-xs)] p-[var(--spacing-system-s)] text-h6"
      >
        <p className="font-semibold">{conflicts.length === 1 ? 'Conflicts with a saved rule' : 'Conflicting rules'}</p>
        {conflicts.map((conflict, index) => {
          const replaced = conflict === target;
          const winner = !replaced && conflictStatus !== 'BLOCKED' ? precedenceText(conflict, proposedScope) : null;
          const customers = conflict.scope.organizations.map(organization => organization.name).join(', ');
          return (
            <div
              key={`${conflict.scope.kind}-${conflict.text}-${index}`}
              className="grid grid-cols-1 gap-[var(--spacing-system-xxs)]"
            >
              <p className="whitespace-pre-wrap break-words">
                <span className="font-semibold">
                  {ruleLayer(conflict.scope.kind)}
                  {customers && ' · ' + customers}
                </span>{' '}
                · {conflict.text}
              </p>
              {replaced && (
                <p>
                  <strong>Approving replaces this rule.</strong> The previous version stays in History.
                </p>
              )}
              {winner && <p className="font-semibold">{winner}</p>}
            </div>
          );
        })}
        {replacing && <p>To keep the existing rule, edit the draft above to resolve the conflict.</p>}
        {conflictStatus === 'CONFLICT' && <p>The conflicting rules stay active wherever they still apply.</p>}
        {conflictStatus === 'BLOCKED' && <p>Edit the draft above to resolve these conflicts before approving.</p>}
      </Alert>
    </div>
  );
}
