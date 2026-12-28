'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { LockedScreen } from '@/app/components/shared/locked-screen';
import { type CustomerLimit, useCustomerLimit } from '@/app/hooks/use-customer-limit';
import type { PermissionGate } from '@/app/hooks/use-permission-gate';
import { EVERY_CUSTOMER_REASON, everyCustomerMessage } from '@/lib/access';
import { PageGate } from './page-gate';

interface EveryCustomerScreenProps {
  /** What covers every customer, as the sentence starts: "A new mailbox". */
  subject: string;
  /** Where the page's own way back leads. */
  back: { label: string; href: string };
}

/** The access message of a page that changes what every customer shares, for a person limited to some of them. */
export function EveryCustomerScreen({ subject, back }: EveryCustomerScreenProps) {
  return (
    <LockedScreen
      title={EVERY_CUSTOMER_REASON}
      description={everyCustomerMessage(subject)}
      actions={
        <Button variant="outline" href={back.href}>
          {back.label}
        </Button>
      }
    />
  );
}

const GATE: Record<CustomerLimit, PermissionGate> = { loading: 'loading', every: 'allowed', limited: 'denied' };

/** Such a page's gate, under its area's own (`AreaGate`): a link to it says why instead of opening a refused form. */
export function EveryCustomerGate({ children, ...screen }: EveryCustomerScreenProps & { children: ReactNode }) {
  return (
    <PageGate gate={GATE[useCustomerLimit()]} refused={<EveryCustomerScreen {...screen} />}>
      {children}
    </PageGate>
  );
}
