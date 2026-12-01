'use client';

import { TabNavigation } from '@flamingo-stack/openframe-frontend-core';
import { BracketCurlyIcon, ClockHistoryIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { TabItem } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { type MailboxDetailTab, TAB_IDS } from '@/lib/routes';
import { TICKETS_ON_HOLD_TITLE } from '../../utils/held-email-presentation';
import { MailboxBlockList } from '../block-list/mailbox-block-list';
import { MailboxHeldEmails } from '../held/mailbox-held-emails';

const [HELD_TAB, BLOCK_LIST_TAB] = TAB_IDS.mailboxDetails;

const MAILBOX_TABS: TabItem[] = [
  { id: HELD_TAB, label: TICKETS_ON_HOLD_TITLE, icon: BracketCurlyIcon },
  { id: BLOCK_LIST_TAB, label: 'Block List', icon: ClockHistoryIcon },
];

function isMailboxDetailTab(value: string | null): value is MailboxDetailTab {
  return TAB_IDS.mailboxDetails.some(tab => tab === value);
}

/**
 * Tickets on Hold and Block List under a mailbox's card (Figma settings 6236-119813, 6236-119872). The URL's `?tab=`
 * is the single source of truth; written over the live query string, so the lists' own params stay.
 */
export function MailboxDetailTabs({ mailboxId }: { mailboxId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const requested = searchParams.get('tab');
  const activeTab = isMailboxDetailTab(requested) ? requested : HELD_TAB;

  const handleTabChange = (tabId: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', tabId);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  return (
    <TabNavigation tabs={MAILBOX_TABS} activeTab={activeTab} onTabChange={handleTabChange}>
      {tabId => (
        <div className="pt-[var(--spacing-system-l)]">
          {tabId === BLOCK_LIST_TAB ? (
            <MailboxBlockList mailboxId={mailboxId} />
          ) : (
            <MailboxHeldEmails mailboxId={mailboxId} />
          )}
        </div>
      )}
    </TabNavigation>
  );
}
