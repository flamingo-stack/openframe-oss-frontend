'use client';

import {
  AlertTriangleIcon,
  CheckCircleIcon,
  MinusCircleIcon,
  XmarkCircleIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Alert } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { graphql, useFragment } from 'react-relay';
import type { forwardingTestFailure_test$key } from '@/__generated__/forwardingTestFailure_test.graphql';
import { ForwardingTestCheckKind, ForwardingTestCheckResult } from '@/generated/schema-enums';
import {
  type FailureContext,
  type ForwardingTestCheckOutcome,
  forwardingTestChecks,
  forwardingTestFailure,
} from '../../utils/forwarding-test-presentation';

const forwardingTestFailureFragment = graphql`
  fragment forwardingTestFailure_test on ForwardingTest {
    failureReason
    ndrStatus
    evidence
    checks {
      kind
      result
    }
  }
`;

const OUTCOME_ICON: Record<ForwardingTestCheckOutcome, ReactNode> = {
  passed: <CheckCircleIcon size={16} className="text-ods-success" />,
  failed: <XmarkCircleIcon size={16} className="text-ods-error" />,
  unknown: <MinusCircleIcon size={16} className="text-ods-text-secondary" />,
};

/**
 * Why a run failed (Figma settings 6236-120460), and which of its checks passed. The title is not bold as in Figma:
 * ODS has no bold `text-h6`. `where` picks the fix: the setup page points at its steps, the Mailbox page names what to
 * check (QA 2026-12-01, Q7).
 */
export function ForwardingTestFailure({
  test,
  where = 'setup',
}: {
  test: forwardingTestFailure_test$key;
  where?: FailureContext;
}) {
  const { failureReason, ndrStatus, evidence, checks } = useFragment(forwardingTestFailureFragment, test);
  // The test email never left (Postmark refused it): the SENT check failed.
  const notSent = checks.some(
    ({ kind, result }) => kind === ForwardingTestCheckKind.SENT && result === ForwardingTestCheckResult.FAILED,
  );
  const { title, description } = forwardingTestFailure({ failureReason, ndrStatus, evidence, notSent }, where);
  const lines = forwardingTestChecks(checks);
  return (
    <Alert variant="error" className="flex items-start gap-[var(--spacing-system-m)] p-[var(--spacing-system-m)]">
      <span className="shrink-0 pt-[var(--spacing-system-xxs)]">
        <AlertTriangleIcon size={20} />
      </span>
      <div className="flex min-w-0 flex-col gap-[var(--spacing-system-xs)]">
        <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
          <p className="text-h6">{title}</p>
          <p className="break-words text-h6">{description}</p>
        </div>
        {lines.length > 0 && (
          <ul aria-label="Test checks" className="flex flex-col gap-[var(--spacing-system-xxs)]">
            {lines.map(line => (
              <li key={line.kind} className="flex items-center gap-[var(--spacing-system-xsf)] text-h6">
                <span aria-hidden className="inline-flex shrink-0">
                  {OUTCOME_ICON[line.outcome]}
                </span>
                <span className={line.outcome === 'unknown' ? 'text-ods-text-secondary' : undefined}>{line.label}</span>
                <span className="sr-only">: {line.outcomeLabel}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Alert>
  );
}
