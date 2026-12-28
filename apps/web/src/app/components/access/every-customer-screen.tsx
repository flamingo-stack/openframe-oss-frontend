'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { LockedScreen } from '@/app/components/shared/locked-screen';
import { EVERY_CUSTOMER_REASON, everyCustomerMessage } from '@/lib/access';

export interface EveryCustomerScreenProps {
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
