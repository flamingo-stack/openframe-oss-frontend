'use client';

import { useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { LoadingWhen, PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { CURSOR_PAGER_KEYS, useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';
import { SearchToolbar } from '@/app/components/shared/search-toolbar';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { useSearchParam } from '@/app/hooks/use-search-param';
import { useStickyToolbar } from '@/app/hooks/use-sticky-toolbar';
import { routes } from '@/lib/routes';
import { TICKETS_ON_HOLD_TITLE } from '../../utils/held-email-presentation';
import { EMAIL_TO_TICKET_PARENTS } from '../shared/email-to-ticket-parents';
import { HeldEmailsTable } from './held-emails-table';

/**
 * `/settings/email-to-ticket/held` (Figma service desk 9288-47241, its table as the mailbox tab's, settings
 * 6236-119813): the held emails of every mailbox, those of a disconnected one included, where the waiting-for-review
 * notice's Review leads. Search matches the subject and the sender (contract part D, Open point 8); the funnel takes
 * one reason. A top-level page, so no prefix; a change to the search or the funnel drops the cursor in the same URL
 * write.
 */
export function HeldEmailsView({ loading = false }: { loading?: boolean }) {
  const handleBack = useSafeBack(routes.settings.emailToTicket.list);
  // The header's breadcrumbs: Settings / Email to ticket / Tickets on Hold.
  useColumnParents(EMAIL_TO_TICKET_PARENTS);
  const { params, setParam } = useApiParams(
    {
      search: { type: 'string', default: '' },
      reason: { type: 'array', default: [] },
    },
    { resetKeys: CURSOR_PAGER_KEYS, resetHistory: 'push' },
  );
  const { search, setSearch } = useSearchParam(params.search, value => setParam('search', value), 300);
  const { toolbarRef, containerStyle, stickyHeaderOffset } = useStickyToolbar();

  return (
    <PageLayout title={TICKETS_ON_HOLD_TITLE} backButton={{ label: 'Back to Email to ticket', onClick: handleBack }}>
      <TableLayoutScope fill>
        <div className="flex flex-col" style={containerStyle}>
          <SearchToolbar
            toolbarRef={toolbarRef}
            placeholder="Search for Email"
            value={search}
            onChange={setSearch}
            disabled={loading}
          />
          {/* The flag's own window draws the table in a loading scope: it draws its loading rows and does not fetch. */}
          <LoadingWhen loading={loading}>
            <HeldEmailsTable
              mailboxId={null}
              search={params.search}
              reasons={params.reason}
              onReasonsChange={next => setParam('reason', next)}
              withMailbox
              stickyHeaderOffset={stickyHeaderOffset}
            />
          </LoadingWhen>
        </div>
      </TableLayoutScope>
    </PageLayout>
  );
}
