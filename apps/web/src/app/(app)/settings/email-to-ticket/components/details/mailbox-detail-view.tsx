'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  Link01BreakIcon,
  Login01Icon,
  PenEditIcon,
  Refresh01LeftIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionRequirement,
  LoadingScope,
  NotFoundError,
  type PageActionButton,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { graphql, useFragment, useLazyLoadQuery } from 'react-relay';
import type { mailboxDetailView_forwarding$key } from '@/__generated__/mailboxDetailView_forwarding.graphql';
import type { mailboxDetailViewQuery as MailboxDetailViewQueryType } from '@/__generated__/mailboxDetailViewQuery.graphql';
import { noop, useRetryKey } from '@/app/components/shared';
import { useEveryCustomerRequirement } from '@/app/hooks/use-every-customer-requirement';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { ForwardingTestState, MailboxAction, MailboxReceivingState } from '@/generated/schema-enums';
import { routes } from '@/lib/routes';
import { ForwardingTestFailure } from '../forwarding/forwarding-test-failure';
import { useForwardingTest } from '../forwarding/use-forwarding-test';
import { MailboxPageFrame } from '../shared/mailbox-page-frame';
import { type RunningAction, useSignInAction } from '../sign-in/use-sign-in-action';
import { DisconnectMailboxDialog } from './disconnect-mailbox-dialog';
import { MailboxDetailTabs } from './mailbox-detail-tabs';
import { MailboxStats } from './mailbox-stats';
import { MailboxSummaryCard } from './mailbox-summary-card';

export const MAILBOX_DETAIL_TITLE = 'Mailbox';

// `mailbox` is null for an unknown, foreign or disconnected id (contract part A).
const mailboxDetailViewQuery = graphql`
  query mailboxDetailViewQuery($id: ID!) {
    mailbox(id: $id) {
      id
      supportAddress
      setUpAt
      defaultOrganization {
        id
      }
      ...mailboxDetailView_forwarding
      ...mailboxSummaryCard_mailbox
      ...mailboxStats_mailbox
      ...disconnectMailboxDialog_mailbox
      ...useSignInAction_mailbox
    }
  }
`;

// What Check Forwarding reads: whether it is offered, a run waiting for its email (the forwarding test's poll keeps
// it current), and why the last run failed.
const mailboxDetailViewForwardingFragment = graphql`
  fragment mailboxDetailView_forwarding on Mailbox {
    actions
    receivingState
    lastTest {
      state
      deadlineAt
      ...forwardingTestFailure_test
    }
  }
`;

const ACTION_ICON_CLASS = 'h-5 w-5 text-ods-text-secondary';

function runningButton(label: string, icon: ReactNode, action: RunningAction): PageActionButton {
  return {
    label,
    variant: 'outline',
    icon,
    onClick: action.onClick,
    loading: action.running,
    disabled: action.running,
  };
}

/**
 * The mailbox's actions. Each changes the mailbox (`disconnectMailbox`, `updateMailbox`, `runForwardingTest`,
 * `startSendAsSignIn`), and mailboxes belong to Tickets: `requires` is its Manage (RBAC), on all of them, and every
 * customer on a mailbox with no Default Customer, which takes the emails of all of them.
 */
export function mailboxDetailActions(
  id: string,
  onDisconnect: () => void,
  checkForwarding?: RunningAction,
  signIn?: RunningAction,
  requires?: ActionRequirement,
): PageActionButton[] {
  const actions: PageActionButton[] = [
    {
      label: 'Disconnect',
      variant: 'outline',
      icon: <Link01BreakIcon className={ACTION_ICON_CLASS} />,
      onClick: onDisconnect,
    },
    {
      label: 'Edit Mailbox',
      variant: 'outline',
      icon: <PenEditIcon className={ACTION_ICON_CLASS} />,
      href: routes.settings.emailToTicket.edit(id),
    },
  ];
  if (checkForwarding) {
    actions.push(
      runningButton('Check Forwarding', <Refresh01LeftIcon className={ACTION_ICON_CLASS} />, checkForwarding),
    );
  }
  if (signIn) actions.push(runningButton('Sign In', <Login01Icon className={ACTION_ICON_CLASS} />, signIn));
  return actions.map(action => ({ ...action, requires }));
}

/**
 * `/settings/email-to-ticket/details?id=` (Figma 4527-132198): the mailbox's card and its 30-day counters, with
 * Disconnect and Edit Mailbox, Check Forwarding on a NOT RECEIVING mailbox (Figma 4631-6900; the test's result moves
 * the receiving state in the card, and a failed run says why under it) and Sign In while replies by email are off
 * (Figma 4631-7277). Under them, Tickets on Hold and Block List (`?tab=`).
 */
export function MailboxDetailView({ id, loading = false }: { id: string; loading?: boolean }) {
  return (
    <LoadingSuspense live label="Loading mailbox" gated={loading}>
      <MailboxDetailReader id={id} />
    </LoadingSuspense>
  );
}

function MailboxDetailReader({ id }: { id: string }) {
  if (useLoadingScope()) return <MailboxDetailLoading id={id} />;
  return <MailboxDetailQuery id={id} />;
}

/** The page before the record answers: the title as a bar, the actions inert, every card in its loading form. */
function MailboxDetailLoading({ id }: { id: string }) {
  return (
    <MailboxPageFrame title={MAILBOX_DETAIL_TITLE} loading actions={mailboxDetailActions(id, noop)}>
      <LoadingScope className="flex flex-col gap-[var(--spacing-system-l)]">
        <MailboxSummaryCard mailbox={null} />
        <MailboxStats mailbox={null} />
        <MailboxDetailTabs mailboxId={id} />
      </LoadingScope>
    </MailboxPageFrame>
  );
}

function MailboxDetailQuery({ id }: { id: string }) {
  const router = useRouter();
  const retryKey = useRetryKey();
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const manageOwn = usePermissionRequirement('TICKETS_MANAGE');
  const manageShared = useEveryCustomerRequirement('TICKETS_MANAGE');
  const { mailbox } = useLazyLoadQuery<MailboxDetailViewQueryType>(
    mailboxDetailViewQuery,
    { id },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  const forwarding = useFragment<mailboxDetailView_forwarding$key>(mailboxDetailViewForwardingFragment, mailbox);
  const signIn = useSignInAction(mailbox ?? null, mailboxDetailViewQuery);
  const forwardingTest = useForwardingTest({
    mailboxId: id,
    pollQuery: mailboxDetailViewQuery,
    state: forwarding?.lastTest.state,
    deadlineAt: forwarding?.lastTest.deadlineAt,
  });
  // A mailbox not saved yet (D52: `setUpAt` is null) has no details yet: its page is the setup it still owes.
  const pending = mailbox != null && mailbox.setUpAt == null;
  useEffect(() => {
    if (pending) router.replace(routes.settings.emailToTicket.new({ id }));
  }, [pending, id, router]);

  // On its way out: to the setup page (not saved yet), or to the list once a disconnect has removed the record.
  if (pending || (!mailbox && leaving)) return <MailboxDetailLoading id={id} />;
  if (!mailbox) {
    return (
      <MailboxPageFrame title={MAILBOX_DETAIL_TITLE}>
        <NotFoundError message="Mailbox not found" onHome={() => router.replace(routes.settings.emailToTicket.list)} />
      </MailboxPageFrame>
    );
  }
  // Offered while the mailbox is not receiving (contract part A, `MailboxAction`), and kept, spinning, while its run waits.
  const running = forwardingTest.isStarting || forwardingTest.waiting;
  const checkForwarding =
    forwarding?.actions.includes(MailboxAction.CHECK_FORWARDING) || running
      ? { onClick: forwardingTest.run, running }
      : undefined;
  // NOT RECEIVING because the last test failed (the card's "Last test failed"): why, and what to check. A run under
  // way, or an email that has arrived since, makes it history.
  const failedTest =
    !running &&
    forwarding?.receivingState === MailboxReceivingState.NOT_RECEIVING &&
    forwarding.lastTest.state === ForwardingTestState.FAILED
      ? forwarding.lastTest
      : null;
  const manage = mailbox.defaultOrganization ? manageOwn : manageShared;
  return (
    <MailboxPageFrame
      title={mailbox.supportAddress}
      actions={mailboxDetailActions(mailbox.id, () => setDisconnectOpen(true), checkForwarding, signIn, manage)}
    >
      <MailboxSummaryCard mailbox={mailbox} />
      {failedTest && <ForwardingTestFailure test={failedTest} where="mailbox" />}
      <MailboxStats mailbox={mailbox} />
      <MailboxDetailTabs mailboxId={mailbox.id} />
      <DisconnectMailboxDialog
        mailbox={mailbox}
        open={disconnectOpen}
        onOpenChange={setDisconnectOpen}
        onLeavingChange={setLeaving}
      />
    </MailboxPageFrame>
  );
}
