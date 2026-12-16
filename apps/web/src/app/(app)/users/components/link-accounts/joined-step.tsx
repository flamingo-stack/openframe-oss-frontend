'use client';

import { Alert, AlertDescription, AlertTitle, Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { joinedSummary } from './join-presentation';
import { MovesCard } from './join-review-parts';
import type { JoinOutcome } from './join-review-step';

export const LINK_ANOTHER_LABEL = 'Link Another';

/**
 * Step 3 of Link accounts (F47, F125): the join landed. What moved is the preview's count the join was made on (the
 * preview and the join ask the same plan, A21); the profile is the one the API returned, so nothing is read again.
 */
export function JoinedStep({
  outcome,
  onLinkAnother,
  onBackToPerson,
}: {
  outcome: JoinOutcome;
  onLinkAnother: () => void;
  onBackToPerson: () => void;
}) {
  const summary = joinedSummary(outcome);
  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]">
      <Alert variant="default" className="border-transparent bg-ods-success-secondary">
        <AlertTitle className="text-ods-success text-h4">{summary.title}</AlertTitle>
        <AlertDescription className="text-ods-text-secondary">{summary.description}</AlertDescription>
      </Alert>
      <section className="flex flex-col gap-[var(--spacing-system-s)]">
        <h2 className="text-ods-text-primary text-h4">What moved</h2>
        <MovesCard moves={outcome.moves} tense="done" />
      </section>
      <div className="flex flex-wrap justify-end gap-[var(--spacing-system-s)]">
        <Button variant="outline" onClick={onLinkAnother}>
          {LINK_ANOTHER_LABEL}
        </Button>
        <Button variant="accent" onClick={onBackToPerson}>
          {`Back to ${outcome.keptName}’s Page`}
        </Button>
      </div>
    </div>
  );
}
