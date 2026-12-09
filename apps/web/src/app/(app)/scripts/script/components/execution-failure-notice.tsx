'use client';

import { scriptExecutionFailureHint } from '@flamingo-stack/openframe-frontend-core/components/features';
import { AlertTriangleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Alert } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { executionFailureReasonLabel } from '../../shared/utils/execution-helpers';

/**
 * Why OpenFrame could not run a script to the end, and what to do next: the reason as the title, the lib's hint under
 * it. Drawn the way a failed forwarding test is (`ForwardingTestFailure`). Nothing for a run with no reason the lib
 * explains: a script's own error (SCRIPT_ERROR) has none, and its output is the explanation.
 */
export function ExecutionFailureNotice({ failureReason }: { failureReason?: string | null }) {
  const hint = scriptExecutionFailureHint(failureReason);
  const title = executionFailureReasonLabel(failureReason);
  if (!hint || !title) return null;
  return (
    <Alert variant="error" className="flex items-start gap-[var(--spacing-system-m)] p-[var(--spacing-system-m)]">
      <span className="shrink-0 pt-[var(--spacing-system-xxs)]">
        <AlertTriangleIcon size={20} />
      </span>
      <div className="flex min-w-0 flex-col gap-[var(--spacing-system-xxs)]">
        <p className="text-h6">{title}</p>
        <p className="break-words text-h6">{hint}</p>
      </div>
    </Alert>
  );
}
