'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { useCustomerLimit, useOwnCustomerIds } from '@/app/hooks/use-customer-limit';
import { outsideCustomersOf } from '@/lib/customer-params';
import { usePageFallback } from '../page-fallback-context';
import { OutsideCustomersPage } from './outside-customers-page';

/**
 * Checks the customers a page's address names (a bookmark, a shared link) against the person's own, before the page
 * reads them (RBAC customer scope, CU-17tkuw6b742). The backend refuses a query that names an outside customer, so the
 * page would only fail; and an action over the filter must never run with that customer quietly gone, as an empty
 * filter means every customer.
 *
 * One gate for every page, in the app's layout: `lib/customer-params.ts` lists the params. Somebody with every
 * customer passes through it.
 *
 * Until `/me` answers the page draws its own loading state, and its requests wait for the same answer (`PageGate`).
 */
export function CustomerParamsGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const limit = useCustomerLimit();
  const own = useOwnCustomerIds();
  const fallback = usePageFallback();
  const outside = own && outsideCustomersOf(pathname, new URLSearchParams(params), own);
  if (!outside) return <>{children}</>;
  // `/me` answered and only the flags are awaited: the page's requests would go out now, and be refused.
  if (limit === 'loading') return <>{fallback}</>;
  // Keyed: another link with other customers is checked again from the start.
  return <OutsideCustomersPage key={`${pathname}?${outside.ids.join()}`} pathname={pathname} outside={outside} />;
}
