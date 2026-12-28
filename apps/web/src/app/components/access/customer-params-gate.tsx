'use client';

import { IdCardIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { authSessionQueryKey } from '@/app/(auth)/auth/hooks/use-auth-session';
import { LockedScreen } from '@/app/components/shared/locked-screen';
import { useOwnCustomerIds } from '@/app/hooks/use-customer-limit';
import { type OutsideCustomers, outsideCustomersOf } from '@/lib/customer-params';
import { usePageFallback } from '../page-fallback-context';

/**
 * Checks the customers a page's address names (a bookmark, a shared link) against the person's own, before the page
 * reads them (RBAC customer scope, CU-17tkuw6b742). The backend refuses a query that names an outside customer, so the
 * page would only fail; and an action over the filter must never run with that customer quietly gone, as an empty
 * filter means every customer.
 *
 * One gate for every page, in the app's layout: `lib/customer-params.ts` lists the params. Somebody with every
 * customer passes through it.
 */
export function CustomerParamsGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const own = useOwnCustomerIds();
  const outside = own && outsideCustomersOf(pathname, new URLSearchParams(params), own);
  if (!outside) return <>{children}</>;
  // Keyed: another link with other customers is checked again from the start.
  return <OutsideCustomersPage key={`${pathname}?${outside.ids.join()}`} pathname={pathname} outside={outside} />;
}

/**
 * The customer may have been given to the person a moment ago, so `/me` is asked once more first: when it now lists
 * the customer, the gate lets the page through. Otherwise the page opens without the outside customers, or, when a
 * filter would be left empty, says so and leaves clearing it to the person.
 */
function OutsideCustomersPage({ pathname, outside }: { pathname: string; outside: OutsideCustomers }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const fallback = usePageFallback();
  const [checked, setChecked] = useState(false);
  const { ids, search, emptiesFilter } = outside;
  const href = search ? `${pathname}?${search}` : pathname;

  useEffect(() => {
    let mounted = true;
    void queryClient.invalidateQueries({ queryKey: authSessionQueryKey }).then(() => {
      if (mounted) setChecked(true);
    });
    return () => {
      mounted = false;
    };
  }, [queryClient]);

  const drops = checked && !emptiesFilter;
  useEffect(() => {
    if (drops) router.replace(href, { scroll: false });
  }, [drops, href, router]);

  if (!checked || drops) return <>{fallback}</>;
  const one = ids.length === 1;
  return (
    <LockedScreen
      icon={<IdCardIcon className="size-8" />}
      title={one ? 'This customer was not found' : 'These customers were not found'}
      description={
        one
          ? 'The customer in this link does not exist, or you do not have access to it.'
          : 'The customers in this link do not exist, or you do not have access to them.'
      }
      actions={
        <Button variant="outline" onClick={() => router.replace(href, { scroll: false })}>
          Clear filter
        </Button>
      }
    />
  );
}
