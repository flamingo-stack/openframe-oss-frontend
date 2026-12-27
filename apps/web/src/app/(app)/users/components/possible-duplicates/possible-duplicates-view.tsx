'use client';

import { type ColumnParent, useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { LoadingWhen, PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCursorPager } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { useDeferredValue, useState } from 'react';
import { useCustomerDetails } from '@/app/(app)/customers/hooks/use-customer-details';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { routes } from '@/lib/routes';
import { JoinProfilesModal } from '../link-accounts/join-profiles-modal';
import type { DuplicatePair } from './possible-duplicate-pair';
import { DUPLICATES_PAGE_SIZE, PossibleDuplicatesTable } from './possible-duplicates-table';
import { useDismissDuplicate } from './use-dismiss-duplicate';

export const POSSIBLE_DUPLICATES_TITLE = 'Possible Duplicates';

/** The question's text (2.8): the two often have one name, so each is told by where it is from. */
export function dismissQuestion({ synced, directory, handMade }: DuplicatePair): string {
  return `${synced.name} from ${directory} and ${handMade.name} added by hand stay two separate profiles. OpenFrame won't suggest this pair again.`;
}

/** What a row's action opened. */
type OpenAction = { kind: 'join' | 'dismiss'; pair: DuplicatePair };

/**
 * `/customers/duplicates`: a customer's possible duplicates (CONTRACT.md 0.12 §1; Figma "IAM 20261225" 2.2, 2.7, 2.8), opened by
 * Review on its Users tab. Each pair is joined into one profile, or kept as two for good.
 */
export function PossibleDuplicatesView({
  organizationId,
  loading = false,
}: {
  organizationId: string;
  /** The page's gate has not answered: the page draws its loading form and reads nothing. */
  loading?: boolean;
}) {
  const router = useRouter();
  const customerHref = routes.customers.details(organizationId, { tab: 'users' });
  const handleBack = useSafeBack(customerHref);
  // The customer page's own read, cached when the pairs are opened from it.
  const customer = useCustomerDetails(loading ? null : organizationId);
  const customerName = customer.organization?.name;
  const nameAwaited = !customerName && (loading || customer.isLoading || customer.isOffline);
  const parents: ColumnParent[] = [];
  if (customerName) parents.push({ label: customerName, href: customerHref });
  else if (nameAwaited) parents.push({ label: '', href: customerHref, loading: true });
  useColumnParents(parents);

  const pager = useCursorPager({
    pageSize: DUPLICATES_PAGE_SIZE,
    ...PAGED_LISTS.possibleDuplicates,
    resetOn: organizationId,
  });
  // The page lags the URL while the next one is read: the pairs on screen stay, dimmed.
  const pageVariables = useDeferredValue(pager.variables);

  // Join and Not the Same Person write the people (Manage on Cloud tenants, RBAC); the pairs stay readable without it.
  const manage = usePermissionRequirement('CLOUD_TENANTS_MANAGE');
  const [open, setOpen] = useState<OpenAction | null>(null);
  const close = () => setOpen(null);
  const { dismiss, isDismissing } = useDismissDuplicate(close);

  return (
    <PageLayout
      title={POSSIBLE_DUPLICATES_TITLE}
      subtitle={
        customerName ? `Profiles at ${customerName} that may be one person.` : 'Profiles that may be one person.'
      }
      backButton={{ label: 'Back', onClick: handleBack }}
    >
      <LoadingWhen loading={loading}>
        <PossibleDuplicatesTable
          organizationId={organizationId}
          position={{ pager, pageVariables }}
          isPending={pageVariables !== pager.variables}
          actions={{
            requires: manage,
            onJoin: pair => setOpen({ kind: 'join', pair }),
            onDismiss: pair => setOpen({ kind: 'dismiss', pair }),
          }}
        />
      </LoadingWhen>
      {open?.kind === 'join' && (
        <JoinProfilesModal
          firstId={open.pair.synced.id}
          secondId={open.pair.handMade.id}
          onClose={close}
          onJoined={keptId => router.push(routes.users.details(keptId))}
        />
      )}
      {open?.kind === 'dismiss' && (
        <ConfirmDialog
          open
          onOpenChange={next => {
            if (!next && !isDismissing) close();
          }}
          title="Keep as Two Profiles?"
          description={dismissQuestion(open.pair)}
          confirmLabel="Keep as Two Profiles"
          variant="default"
          isPending={isDismissing}
          onConfirm={() => dismiss(open.pair)}
        />
      )}
    </PageLayout>
  );
}
