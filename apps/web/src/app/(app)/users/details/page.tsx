'use client';

import { notFound } from 'next/navigation';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { useRequiredIdParam } from '@/app/hooks/use-required-id-param';
import { routes } from '@/lib/routes';
import { TenantPageShell } from '../../cloud-tenant-management/components/shared/tenant-page-shell';
import {
  useClientIdentityGate,
  useTenantManagementV2Gate,
} from '../../cloud-tenant-management/components/shared/use-tenant-management-gate';
import { ProfileDetailView } from '../components/profile-detail/profile-detail-view';
import { USER_DETAIL_TITLE } from '../components/user-detail/user-detail-header';
import { UserDetailView } from '../components/user-detail/user-detail-view';

export default function UserDetailsPage() {
  const gate = useTenantManagementV2Gate();
  // With `client-identity` on the page is a person's (`?id=` a profile id; an account id still opens its account).
  const identity = useClientIdentityGate();
  // `?id=` (an account id) missing → the list. Null while redirecting.
  const id = useRequiredIdParam(routes.users.list);
  if (gate === 'off') {
    notFound();
  }
  if (!id) {
    return null;
  }
  return (
    <TenantPageShell
      title={USER_DETAIL_TITLE}
      errorMessage="Couldn't load this user."
      resetKey={id}
      listHref={routes.users.list}
    >
      {/* The tabs' tables are sections of a longer page: in the grid layout the page scrolls, not a table. */}
      <TableLayoutScope>
        {/* Keyed by id: the router reuses this segment when only `?id=` changes. Until the flags answer, today's page
            in its loading scope. */}
        {identity === 'on' ? (
          <ProfileDetailView key={id} id={id} />
        ) : (
          <UserDetailView key={id} id={id} loading={gate === 'loading' || identity === 'loading'} />
        )}
      </TableLayoutScope>
    </TenantPageShell>
  );
}
