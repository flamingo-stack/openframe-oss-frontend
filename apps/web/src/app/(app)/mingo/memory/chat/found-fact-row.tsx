import { useProfileCustomers } from '@/app/(app)/monitoring/profiles/use-profile-customers';
import type { UserSummary } from '@/graphql/users/user-summary-fields';
import { formatDate } from '@/lib/format-date';
import { pluralize } from '@/lib/pluralize';
import type { MemoryKind } from '../api/memory-api';

export interface FoundFact {
  id: string;
  text: string;
  kind: MemoryKind;
  customerIds: string[];
  contributorId: string;
  analyzerAuthored: boolean;
  updatedAt?: string;
  expiresAt?: string;
}

export function CustomerNames({ ids, fallback }: { ids: readonly string[]; fallback: string }) {
  const { options } = useProfileCustomers(ids);
  const names = ids.map(id => options.find(option => option.value === id)?.label).filter(Boolean);
  return <>{names.length > 0 ? names.join(', ') : fallback}</>;
}

export function FoundFactRow({ fact, contributor }: { fact: FoundFact; contributor?: UserSummary }) {
  const name = contributor?.name?.trim();
  const showContributor = name && !contributor?.deleted && name !== contributor?.email;
  const meta = [
    fact.kind === 'RULE' ? 'Rule' : 'Note',
    fact.updatedAt ? `updated ${formatDate(fact.updatedAt)}` : null,
    fact.expiresAt ? `kept until ${formatDate(fact.expiresAt)}` : null,
  ].filter(Boolean);

  return (
    <li className="flex flex-col gap-[var(--spacing-system-xxs)] py-[var(--spacing-system-xxs)]">
      <span className="whitespace-pre-wrap break-words text-ods-text-primary">{fact.text}</span>
      {showContributor && (
        <span className="self-start rounded-sm bg-ods-warning-tint px-1.5 py-0.5 text-ods-warning-tint-text">
          {fact.analyzerAuthored ? `Written by Mingo after ${name}'s chat` : `Contributor · ${name}`}
        </span>
      )}
      <span className="text-ods-text-secondary">
        {meta.join(' · ')}
        {fact.customerIds.length > 0 && (
          <>
            {' · '}
            <CustomerNames ids={fact.customerIds} fallback={pluralize(fact.customerIds.length, 'customer')} />
          </>
        )}
      </span>
    </li>
  );
}
