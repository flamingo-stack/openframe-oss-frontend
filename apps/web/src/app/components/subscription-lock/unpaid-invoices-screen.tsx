'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { ErrorBoundary } from '@flamingo-stack/openframe-frontend-core/components/features';
import { ExternalLinkIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, LoadingItems, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ReactNode, useMemo } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { unpaidInvoicesScreenQuery as UnpaidInvoicesScreenQueryType } from '@/__generated__/unpaidInvoicesScreenQuery.graphql';
import {
  type InvoiceRow,
  isOutstandingInvoice,
  toInvoiceRow,
} from '@/app/(app)/settings/billing-usage/components/shared/invoice-row';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared/content-error-boundary';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { SubscriptionStatus } from '@/generated/schema-enums';
import { routes } from '@/lib/routes';
import { BillingDeadlineNotice } from './billing-deadline-notice';
import { ContactSupportButton, LockScreenActions } from './lock-screen-actions';
import { byOldestFirst, OutstandingInvoiceRow } from './outstanding-invoice-row';
import { WorkspaceInactiveScreen } from './workspace-inactive-screen';

/**
 * The invoices the workspace still owes, and nothing else.
 *
 * `pendingInvoices` is the tenant's full Stripe history, so the screen filters
 * it down itself (see `isOutstanding`) rather than asking for a subset the
 * schema does not offer. The row is the one the billing page's table reads
 * (`invoice-row.ts`), so the two lists select one shape.
 */
const unpaidInvoicesScreenQuery = graphql`
  query unpaidInvoicesScreenQuery {
    subscription {
      id
      pendingInvoices {
        ...invoiceRow_invoice
      }
    }
  }
`;

/** The two steps of one unpaid invoice this screen is for — see `subscription-status.ts`. */
type DebtStatus = typeof SubscriptionStatus.PAST_DUE | typeof SubscriptionStatus.SUSPENDED;

interface DebtCopy {
  title: string;
  /** What happened; who can put it right follows (`PAY_REMEDY`, `ASK_REMEDY`). */
  description: string;
  /** The backend says money is owed, but there is no open invoice to pay. */
  nothingOutstanding: string;
}

const DEBT_COPY: Record<DebtStatus, DebtCopy> = {
  [SubscriptionStatus.PAST_DUE]: {
    title: 'Your Invoice Is Overdue',
    description:
      "An invoice is past its due date, so the dashboard is locked until it's paid. Your agents keep working in the meantime.",
    nothingOutstanding:
      "The dashboard is locked over an overdue invoice, and we can't find an open one to settle. Contact support and we'll sort it out.",
  },
  [SubscriptionStatus.SUSPENDED]: {
    title: 'Your Organization Has Been Suspended',
    description: "The invoice wasn't paid within 30 days, so access to OpenFrame has been paused.",
    nothingOutstanding:
      "This workspace's access is paused and we can't find an open invoice to settle. Contact support and we'll sort it out.",
  },
};

/** The way out, for someone who may pay (Billing Manage) and for someone who may only read billing. */
const PAY_REMEDY = 'Pay the outstanding balance to restore access instantly.';
const ASK_REMEDY = 'Ask your workspace administrator to pay the outstanding balance to restore access.';

/**
 * How many invoice rows the list draws while it is read (the outstanding invoices are not paged): one, because at
 * least one is why the workspace is locked.
 */
const UNPAID_INVOICES_SKELETON_ROWS = 1;

/** Shown when the invoices themselves cannot be loaded — the one thing this screen is for. */
const INVOICES_UNAVAILABLE_DESCRIPTION =
  "We couldn't load the outstanding invoices for this workspace. Try again in a moment, or contact support to have access restored.";

interface UnpaidInvoicesScreenProps {
  status: DebtStatus;
}

/**
 * The lock screen for a workspace that owes an invoice: `PAST_DUE` (the
 * dashboard is locked, the agents still run) or `SUSPENDED` (everything is
 * paused).
 *
 * Unlike the other locks this one has a remedy that is neither a plan nor a
 * checkout: an invoice that already exists and is waiting to be paid. So this
 * screen replaces the plan picker rather than decorating it — picking a plan is
 * not what gets this workspace back.
 *
 * Every outstanding invoice is listed, each openable on its own, because a
 * workspace can fall behind by more than one and only the customer knows which
 * one their finance team is asking about. The primary CTA opens the OLDEST —
 * the one the lock is actually counting from.
 *
 * Reached only on builds where payments may be shown: `SubscriptionLockContent`
 * routes the native builds to `WorkspaceInactiveScreen` before this module is
 * even fetched, and it must stay that way — amounts and a "Pay Invoice" CTA are
 * precisely what App Store Guideline 3.1.1 forbids there (see
 * `billing-visibility.ts`).
 */
export function UnpaidInvoicesScreen({ status, loading = false }: UnpaidInvoicesScreenProps & { loading?: boolean }) {
  return (
    // Same reasoning as the paywall's: this screen IS what a locked workspace
    // gets instead of the app, so a throw here would land on the root error page
    // and leave the user with no way out at all. The degraded screen still
    // carries the sign-out, the self-deletion and the support form.
    //
    // The outer boundary only gives each visit its own key (`useRetryKey`). The
    // plain one inside is what catches: `ContentErrorBoundary` retries on its own
    // when the network comes back, which would close a support form being filled in.
    <ContentErrorBoundary label="UnpaidInvoices">
      <ErrorBoundary
        fallback={
          <WorkspaceInactiveScreen
            title={DEBT_COPY[status].title}
            description={INVOICES_UNAVAILABLE_DESCRIPTION}
            action={<ContactSupportButton />}
          />
        }
      >
        <UnpaidInvoicesShell>
          <UnpaidInvoicesContent status={status} loading={loading} />
        </UnpaidInvoicesShell>
      </ErrorBoundary>
    </ContentErrorBoundary>
  );
}

/**
 * Page frame plus the actions row.
 *
 * The actions sit OUTSIDE the `Suspense` boundary on purpose: they own the
 * support and delete-account dialogs, and a boundary resolving under an open
 * dialog unmounts the fallback — closing whatever the user had started typing
 * into it.
 */
function UnpaidInvoicesShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col gap-[var(--spacing-system-xl)] p-[var(--spacing-system-l)]">
      {children}
      {/* No "Check Again", as the design (1779:20170) has it. The guard reads the
          status once per load, so an invoice paid in the Stripe tab lifts the
          lock on the next load of the app. */}
      <LockScreenActions />
    </div>
  );
}

/**
 * The invoices, with their own boundary. One body for every wait: a gate above it (the role check: `loading`, its
 * query not sent yet) and the invoice query; in its scope the reader draws the body with no invoices.
 */
function UnpaidInvoicesContent({ loading = false, ...props }: UnpaidInvoicesScreenProps & { loading?: boolean }) {
  return (
    <LoadingSuspense gated={loading} label="Loading invoices">
      <UnpaidInvoicesContentReader {...props} />
    </LoadingSuspense>
  );
}

function UnpaidInvoicesContentReader(props: UnpaidInvoicesScreenProps) {
  if (useLoadingScope()) return <UnpaidInvoicesMain status={props.status} invoices={null} />;
  return <UnpaidInvoicesContentLive {...props} />;
}

function UnpaidInvoicesContentLive({ status }: UnpaidInvoicesScreenProps) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<UnpaidInvoicesScreenQueryType>(
    unpaidInvoicesScreenQuery,
    {},
    {
      fetchPolicy: 'store-and-network',
      fetchKey: retryKey,
      // This IS the lock screen. Gating it behind the subscription gate would
      // park the one query that shows the way out of the lock.
      networkCacheConfig: { metadata: { skipSubscriptionGate: true } },
    },
  );

  // `null` when the subscription answered without its invoices (Stripe could
  // not be reached): the workspace is still locked, but there is nothing to
  // list and nothing to open — which is a different screen from "none owed".
  const pendingInvoices = data.subscription?.pendingInvoices ?? null;
  const invoices = useMemo(
    () => (pendingInvoices ? pendingInvoices.map(toInvoiceRow).filter(isOutstandingInvoice).sort(byOldestFirst) : null),
    [pendingInvoices],
  );

  if (invoices == null) return <UnpaidInvoicesMain status={status} invoices={null} unavailable />;
  return <UnpaidInvoicesMain status={status} invoices={invoices} />;
}

interface UnpaidInvoicesMainProps extends UnpaidInvoicesScreenProps {
  /**
   * `null` while the invoices are on their way (rendered in a loading scope) — the copy is already true then,
   * the rows draw their own loading state and the CTA renders as itself, disabled.
   */
  invoices: readonly InvoiceRow[] | null;
  /** The invoices could not be loaded at all: say so, and offer the support form the shell carries. */
  unavailable?: boolean;
}

function UnpaidInvoicesMain({ status, invoices, unavailable = false }: UnpaidInvoicesMainProps) {
  const copy = DEBT_COPY[status];
  // Paying is a change of billing; opening an invoice from its row is reading it.
  const requires = usePermissionRequirement('BILLING_MANAGE');
  const loading = useLoadingScope() || (invoices == null && !unavailable);
  // The oldest outstanding invoice with a payment link — the lock counts from
  // the oldest, and an invoice Stripe has not finalized has no link yet,
  // so the single big CTA opens the oldest one that can actually be paid. Every
  // other one is still reachable from its own row.
  const payUrl = invoices?.find(invoice => invoice.hostedInvoiceUrl)?.hostedInvoiceUrl ?? null;
  const nothingOutstanding = invoices != null && invoices.length === 0;
  const nothingPayable = invoices != null && invoices.length > 0 && payUrl == null;

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-[var(--spacing-system-xl)]">
      <div className="flex w-full max-w-[960px] flex-col gap-[var(--spacing-system-xs)] text-center">
        <h1 className="text-ods-text-primary text-h2">{copy.title}</h1>
        <p className="text-ods-text-secondary text-h4">
          {unavailable
            ? INVOICES_UNAVAILABLE_DESCRIPTION
            : nothingOutstanding
              ? copy.nothingOutstanding
              : `${copy.description} ${isUnmet(requires) ? ASK_REMEDY : PAY_REMEDY}`}
        </p>
      </div>

      {/* The date this screen counts to, and the amount: shown once the invoices have answered, so the screen
          settles in one step. */}
      <BillingDeadlineNotice status={status} gated={loading} />

      {!unavailable && !nothingOutstanding && (
        <>
          <div className="flex w-full max-w-[960px] flex-col gap-[var(--spacing-system-xs)]">
            {loading || invoices == null ? (
              <LoadingItems count={UNPAID_INVOICES_SKELETON_ROWS}>
                {() => <OutstandingInvoiceRow invoice={null} />}
              </LoadingItems>
            ) : (
              invoices.map(invoice => <OutstandingInvoiceRow key={invoice.id} invoice={invoice} />)
            )}
          </div>

          <div className="relative flex flex-wrap justify-center gap-[var(--spacing-system-m)]">
            {/* PAST_DUE leaves Billing & Usage open (`isRouteOpenWhileLocked`),
                and the nav is disabled under the lock, so this is the way there. */}
            {status === SubscriptionStatus.PAST_DUE && (
              <Button variant="outline" href={routes.settings.billingUsage()}>
                Open Billing & Usage
              </Button>
            )}
            <RequirementTooltip requires={requires}>
              <Button
                {...(payUrl && !isUnmet(requires) ? { href: payUrl, openInNewTab: true } : { disabled: true })}
                rightIcon={<ExternalLinkIcon />}
              >
                Pay Invoice
              </Button>
            </RequirementTooltip>
            {/* Under the actions and out of the flow: it appears only once the invoices answer, so it must move
                nothing on this vertically centred screen. */}
            {nothingPayable && (
              <p className="absolute inset-x-0 top-full mt-[var(--spacing-system-xs)] text-center text-ods-error text-h6">
                These invoices have no payment link yet. Contact support to settle them.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
