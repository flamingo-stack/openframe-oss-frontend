'use client';

import type { PageBreadcrumbParent } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { Button, PageTrail } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { LockedScreen } from '@/app/components/shared/locked-screen';
import { EVERY_CUSTOMER_REASON, everyCustomerMessage } from '@/lib/access';

export interface EveryCustomerScreenProps {
  /** What covers every customer, as the sentence starts: "A new mailbox". */
  subject: string;
  /** The closed page, in the breadcrumbs: its title and the levels above it. Not given: the header names the section. */
  page?: { title: string; breadcrumbs: readonly PageBreadcrumbParent[] };
  /** What the person may open instead: the same settings, to read. */
  action?: { label: string; href: string };
}

/** The access message of a page that changes what every customer shares, for a person limited to some of them. */
export function EveryCustomerScreen({ subject, page, action }: EveryCustomerScreenProps) {
  return (
    <>
      {page && <PageTrail parents={page.breadcrumbs} current={page.title} />}
      <LockedScreen
        title={EVERY_CUSTOMER_REASON}
        description={everyCustomerMessage(subject)}
        actions={
          action && (
            <Button variant="outline" href={action.href}>
              {action.label}
            </Button>
          )
        }
      />
    </>
  );
}
