'use client';

import { useMemo } from 'react';
import { useProfileCustomers } from '@/app/(app)/monitoring/profiles/use-profile-customers';
import { useAuthSession } from '@/app/(auth)/auth/hooks/use-auth-session';
import { usePermissionGate } from '@/app/hooks/use-permission-gate';
import type { MeAccess } from '@/lib/access';
import { rawIdOfType } from '@/lib/relay-id';
import { isBuiltInRole, type KeyAccessView, keyAccessView } from '../utils/api-key-access';
import type { ApiKeyRecord } from './use-api-keys';
import { useGrantableAccess } from './use-grantable-access';

type KeyAccessFields = Pick<ApiKeyRecord, 'roleId' | 'customers'>;

const NO_IDS: readonly string[] = [];

/** The customers the person is limited to, by raw organization id. */
function ownCustomerNames(me: MeAccess | null) {
  return (me?.customers?.items ?? []).map(({ id, name }) => [rawIdOfType('Organization', id), name] as const);
}

/**
 * The role and customers of the person's keys in words, or null while roles are not drawn (then nothing is asked).
 * Names come from what the person has (`/me`), the roles they may give, and the customers they may see.
 */
export function useKeyAccess(
  keys: readonly KeyAccessFields[],
  drawn: boolean,
): ((apiKey: KeyAccessFields) => KeyAccessView) | null {
  const { me } = useAuthSession();
  const seesCustomers = usePermissionGate('CUSTOMERS_VIEW') === 'allowed';

  const hasCustomRole = keys.some(({ roleId }) => roleId && !isBuiltInRole(roleId));
  const { access, isLoading: rolesLoading } = useGrantableAccess(drawn && hasCustomRole, 'store-or-network');

  const ownIds = new Set(ownCustomerNames(me).map(([id]) => id));
  const others = keys.flatMap(({ customers }) => customers?.organizationIds ?? []).filter(id => !ownIds.has(id));
  const { options, isLoading: customersLoading } = useProfileCustomers(drawn && seesCustomers ? others : NO_IDS);
  const isLoading = rolesLoading || customersLoading;

  // Memoized for its identity: the table's rows are built with it, and new rows are all drawn again.
  return useMemo(() => {
    if (!drawn) return null;
    const names = {
      roles: new Map([
        ...(access?.roles.map(({ id, name }) => [id, name] as const) ?? []),
        ...(me?.role ? [[me.role.id, me.role.name] as const] : []),
      ]),
      customers: new Map([...options.map(({ value, label }) => [value, label] as const), ...ownCustomerNames(me)]),
      isLoading,
    };
    return apiKey => keyAccessView(apiKey, me, names);
  }, [drawn, access, me, options, isLoading]);
}
