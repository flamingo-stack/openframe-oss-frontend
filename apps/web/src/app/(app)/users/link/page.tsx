'use client';

import { PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { notFound, useSearchParams } from 'next/navigation';
import { useRequiredIdParam } from '@/app/hooks/use-required-id-param';
import { routes } from '@/lib/routes';
import { TenantPageShell } from '../../cloud-tenant-management/components/shared/tenant-page-shell';
import { useClientIdentityGate } from '../../cloud-tenant-management/components/shared/use-tenant-management-gate';
import { LINK_ACCOUNTS_TITLE, LinkAccountsView } from '../components/link-accounts/link-accounts-view';

/**
 * Link accounts (client identity, the join wizard): `?id=` the person it opens from, `?with=` the other profile of a
 * Possible duplicates pair. Only with `client-identity` on: with it off there is no join (CONTRACT.md 0.12 §7).
 */
export default function LinkAccountsPage() {
  const identity = useClientIdentityGate();
  const withId = useSearchParams().get('with');
  // `?id=` missing → the list. Null while redirecting.
  const id = useRequiredIdParam(routes.users.list);
  if (identity === 'off') {
    notFound();
  }
  if (!id) {
    return null;
  }
  return (
    <TenantPageShell
      title={LINK_ACCOUNTS_TITLE}
      errorMessage="Couldn't load this person."
      resetKey={id}
      listHref={routes.users.list}
    >
      {/* Keyed by id: the router reuses this segment when only `?id=` changes, and the steps start over. */}
      {identity === 'on' ? (
        <LinkAccountsView key={`${id}:${withId ?? ''}`} id={id} withId={withId} />
      ) : (
        <PageLayout title={LINK_ACCOUNTS_TITLE} loading>
          <div className="min-h-[24rem]" aria-hidden />
        </PageLayout>
      )}
    </TenantPageShell>
  );
}
