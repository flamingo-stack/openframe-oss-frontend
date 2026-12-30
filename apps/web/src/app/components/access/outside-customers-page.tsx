'use client';

import { IdCardIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { authSessionQueryKey } from '@/app/(auth)/auth/hooks/use-auth-session';
import { LockedScreen } from '@/app/components/shared/locked-screen';
import type { OutsideCustomers } from '@/lib/customer-params';
import { usePageFallback } from '../page-fallback-context';

/**
 * What `CustomerParamsGate` draws in place of a page whose address names a customer the person does not have.
 *
 * The customer may have been given to the person a moment ago, so `/me` is asked once more first: when it now lists
 * the customer, the gate lets the page through. Otherwise the page opens without the outside customers, or, when a
 * filter would be left empty, says so and leaves clearing it to the person.
 */
export function OutsideCustomersPage({ pathname, outside }: { pathname: string; outside: OutsideCustomers }) {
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
