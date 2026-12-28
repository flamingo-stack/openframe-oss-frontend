'use client';

import { DataTable } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { CURSOR_PAGER_KEYS, useApiParams, useCursorPager } from '@flamingo-stack/openframe-frontend-core/hooks';
import { forwardRef, useDeferredValue, useImperativeHandle, useState } from 'react';
import { OrganizationFilter } from '@/app/(app)/tickets/components/organization-filter';
import { ContentErrorBoundary } from '@/app/components/shared';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { PAGED_LISTS } from '@/lib/paged-lists';
import {
  ACCESS_CHANGES_PAGE_SIZE,
  ACCESS_CHANGES_PARAM_PREFIX,
  ACCESS_CHANGES_PARAM_SCHEMA,
} from '../lib/access-changes-params';
import { AccessChangesTable } from './access-changes-table';

/** The tab's line under the page title: what the list holds. */
export const ACCESS_CHANGES_SUBTITLE =
  'Access changes: who linked, unlinked, added or decided on a person, and when. Newest first.';

export const ACCESS_CHANGES_LOAD_ERROR_MESSAGE = "Couldn't load the access changes.";

export interface AccessChangesListRef {
  /** Read the newest changes: the first page, read again. */
  refresh: () => void;
}

interface AccessChangesListProps {
  /** The page's gate is not answered yet: the list draws its loading form and reads nothing. */
  scoped?: boolean;
}

/**
 * Logs › Access changes (CONTRACT.md 0.12 §1, `accessChanges`): one line per change to who a person is, with its actor
 * (F85). The customer filter is the one the API has; a person's own lines are not shown on the user page (FE question
 * #12, default: Logs only).
 *
 * TODO(FE question #18, design): the frame and the filters of this tab. There is no filter by action, actor or date:
 * phase 1's API has none.
 */
export const AccessChangesList = forwardRef<AccessChangesListRef, AccessChangesListProps>(
  function AccessChangesListImpl({ scoped = false }, ref) {
    const { params, setParam } = useApiParams(ACCESS_CHANGES_PARAM_SCHEMA, {
      prefix: ACCESS_CHANGES_PARAM_PREFIX,
      resetKeys: CURSOR_PAGER_KEYS,
      resetHistory: 'push',
    });
    const pager = useCursorPager({
      prefix: ACCESS_CHANGES_PARAM_PREFIX,
      pageSize: ACCESS_CHANGES_PAGE_SIZE,
      ...PAGED_LISTS.accessChanges,
      resetOn: params.customer,
    });
    const [refreshKey, setRefreshKey] = useState(0);
    const organizationId = params.customer || null;
    // The customer and the page lag the URL together while the next page is read: the rows on screen stay, dimmed.
    const deferredCustomer = useDeferredValue(organizationId);
    const deferredPage = useDeferredValue(pager.variables);
    const isPending = deferredCustomer !== organizationId || deferredPage !== pager.variables;

    useImperativeHandle(ref, () => ({
      refresh: () => {
        if (scoped) return;
        pager.dropCursor();
        setRefreshKey(key => key + 1);
      },
    }));

    return (
      <DataTable.Frame className="flex flex-col gap-[var(--spacing-system-m)]">
        <DataTable.Frame.Toolbar className="-my-[var(--spacing-system-m)] py-[var(--spacing-system-m)]">
          <OrganizationFilter
            value={organizationId ? [organizationId] : []}
            onChange={next => setParam('customer', next.at(-1) ?? '')}
            maxItems={1}
            className="content-md:max-w-[24rem]"
          />
        </DataTable.Frame.Toolbar>
        {/* Around the table only: after a failed read the customer filter stays usable, and Refresh or Retry reads
          again. */}
        <ContentErrorBoundary
          label="AccessChangesList"
          resetKey={`${deferredCustomer}:${refreshKey}`}
          message={ACCESS_CHANGES_LOAD_ERROR_MESSAGE}
        >
          <TableLayoutScope>
            <AccessChangesTable
              scoped={scoped}
              organizationId={deferredCustomer}
              pager={pager}
              pageVariables={deferredPage}
              isPending={isPending}
              refreshKey={refreshKey}
              onClearFilter={() => setParam('customer', '')}
            />
          </TableLayoutScope>
        </ContentErrorBoundary>
      </DataTable.Frame>
    );
  },
);
