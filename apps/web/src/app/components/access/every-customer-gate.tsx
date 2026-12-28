'use client';

import type { ReactNode } from 'react';
import { type CustomerLimit, useCustomerLimit } from '@/app/hooks/use-customer-limit';
import type { PermissionGate } from '@/app/hooks/use-permission-gate';
import { EveryCustomerScreen, type EveryCustomerScreenProps } from './every-customer-screen';
import { PageGate } from './page-gate';

const GATE: Record<CustomerLimit, PermissionGate> = { loading: 'loading', every: 'allowed', limited: 'denied' };

/**
 * The gate of a page that changes what every customer shares, under its area's own (`AreaGate`): a link to it says why
 * instead of opening a refused form.
 */
export function EveryCustomerGate({ children, ...screen }: EveryCustomerScreenProps & { children: ReactNode }) {
  return (
    <PageGate gate={GATE[useCustomerLimit()]} refused={<EveryCustomerScreen {...screen} />}>
      {children}
    </PageGate>
  );
}
