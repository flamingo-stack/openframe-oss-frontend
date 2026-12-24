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
import type { DuplicatePair, DuplicateProfile } from './possible-duplicate-pair';
import { DUPLICATES_PAGE_SIZE, PossibleDuplicatesTable } from './possible-duplicates-table';
import { NOT_THE_SAME_PERSON_LABEL, useDismissDuplicate } from './use-dismiss-duplicate';

export const POSSIBLE_DUPLICATES_TITLE = 'Possible Duplicates';

const withEmail = ({ name, email }: DuplicateProfile) => (email ? `${name} (${email})` : name);

/** The question's text: whose profiles, by address too (the two often have one name), and that it is final. */
export function dismissQuestion({ synced, handMade }: DuplicatePair): string {
  return `${withEmail(synced)} and ${withEmail(handMade)} stay two profiles, and they won't be suggested as a pair again.`;
}

/** What a row's action opened. */
type OpenAction = { kind: 'join' | 'dismiss'; pair: DuplicatePair };

/**
 * `/customers/duplicates`: a customer's possible duplicates (CONTRACT.md 0.12 §1; Figma "IAM" 2.2, 2.7), opened by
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
          title="Keep as two profiles?"
          description={dismissQuestion(open.pair)}
          confirmLabel={NOT_THE_SAME_PERSON_LABEL}
          variant="warning"
          isPending={isDismissing}
          onConfirm={() => dismiss(open.pair.id)}
        />
      )}
    </PageLayout>
  );
}
