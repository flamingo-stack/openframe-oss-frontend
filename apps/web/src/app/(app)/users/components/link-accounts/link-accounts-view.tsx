'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { Link01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { PageLayout, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type {
  linkAccountsViewQuery as LinkAccountsQueryType,
  linkAccountsViewQuery$data,
} from '@/__generated__/linkAccountsViewQuery.graphql';
import { EmptyState, useRetryKey } from '@/app/components/shared';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';
import { JoinCandidatesStep } from './join-candidates-step';
import { firstNameOf } from './join-presentation';
import { type JoinOutcome, JoinReviewStep } from './join-review-step';
import { JoinedStep } from './joined-step';

/**
 * `/users/link`: Link accounts, the join wizard (CONTRACT.md 0.12 §1; FL5, FL6, D15): opened from a person's page
 * (F13), and from a Possible duplicates row with the pair (`?with=`). Three steps: who else may be this person, the
 * review of the pair, and the join that landed.
 */
const linkAccountsViewQuery = graphql`
  query linkAccountsViewQuery($id: ID!) {
    profile(id: $id) {
      id
      displayName
      firstName
      notAPerson
    }
  }
`;

type Person = NonNullable<linkAccountsViewQuery$data['profile']>;

export const LINK_ACCOUNTS_TITLE = 'Link Accounts';

type Step = { kind: 'pick' } | { kind: 'review'; otherId: string } | { kind: 'joined'; outcome: JoinOutcome };

export function LinkAccountsView({ id, withId }: { id: string; withId: string | null }) {
  return (
    <LoadingSuspense live label="Loading the person">
      <PersonReader id={id} withId={withId} />
    </LoadingSuspense>
  );
}

function PersonReader({ id, withId }: { id: string; withId: string | null }) {
  const handleBack = useSafeBack(routes.users.details(id));
  if (useLoadingScope()) {
    return (
      <PageLayout title={LINK_ACCOUNTS_TITLE} backButton={{ label: 'Back', onClick: handleBack }} loading>
        <div className="min-h-[24rem]" aria-hidden />
      </PageLayout>
    );
  }
  return <PersonQuery id={id} withId={withId} />;
}

function PersonQuery({ id, withId }: { id: string; withId: string | null }) {
  const retryKey = useRetryKey();
  const { profile } = useLazyLoadQuery<LinkAccountsQueryType>(
    linkAccountsViewQuery,
    { id },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  return <LinkAccountsPage id={id} person={profile} withId={withId} />;
}

function LinkAccountsPage({
  id,
  person,
  withId,
}: {
  id: string;
  person: Person | null | undefined;
  withId: string | null;
}) {
  const router = useRouter();
  // A folded id reads as the kept profile (CONTRACT.md 0.12 §1): the page acts on the id `profile` returned.
  const personId = person?.id ?? id;
  const handleBack = useSafeBack(routes.users.details(personId));
  const [step, setStep] = useState<Step>(() =>
    withId && withId !== personId ? { kind: 'review', otherId: withId } : { kind: 'pick' },
  );

  if (!person || person.notAPerson) {
    return (
      <PageLayout title={LINK_ACCOUNTS_TITLE} backButton={{ label: 'Back', onClick: handleBack }}>
        <EmptyState
          icon={<Link01Icon />}
          title={person ? 'This profile is marked Not a person' : 'This person no longer exists'}
          description={person ? 'Only a person can be joined with another profile.' : undefined}
        />
      </PageLayout>
    );
  }

  const firstName = firstNameOf(person);
  const title = `${LINK_ACCOUNTS_TITLE} for ${firstName}`;
  return (
    <PageLayout
      title={title}
      subtitle="Two profiles of one person become one: one the directory sync made, one made by hand."
      backButton={{ label: 'Back', onClick: handleBack }}
    >
      {step.kind === 'pick' && (
        <JoinCandidatesStep
          profileId={person.id}
          firstName={firstName}
          onPick={otherId => setStep({ kind: 'review', otherId })}
        />
      )}
      {step.kind === 'review' && (
        <JoinReviewStep
          key={step.otherId}
          pageId={person.id}
          otherId={step.otherId}
          onBack={() => setStep({ kind: 'pick' })}
          onJoined={outcome => setStep({ kind: 'joined', outcome })}
        />
      )}
      {step.kind === 'joined' && (
        <JoinedStep
          outcome={step.outcome}
          onLinkAnother={() => {
            setStep({ kind: 'pick' });
            // The person may have been the profile that folded: Link Another goes on from the one that stayed.
            if (step.outcome.keptId !== id) router.replace(routes.users.link(step.outcome.keptId));
          }}
          onBackToPerson={() => router.push(routes.users.details(step.outcome.keptId))}
        />
      )}
    </PageLayout>
  );
}
