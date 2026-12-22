/**
 * The grouped list's table while its rows are read: the columns the loaded list will have, so nothing is added or
 * taken away when the rows arrive.
 */

import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { answerTableFlag, gridLoadingHeaderCells, stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

// The columns' modules declare their fragments at load; no row is read here.
vi.mock('react-relay', async importOriginal => {
  const environment = {};
  return {
    ...(await importOriginal<Record<string, unknown>>()),
    graphql: () => ({}),
    useRelayEnvironment: () => environment,
  };
});
// A row's assignee picker reads the people it offers: a stand-in.
vi.mock('./incident-group-assignee', () => ({ IncidentGroupAssignee: () => <span data-assignee /> }));

import { GroupsLoadingTable } from './incident-groups-loading-table';

let container: HTMLDivElement;
let root: Root;

/** How many columns the loading grid draws for these flags. */
function loadingColumns(flags: { withSource: boolean; unanswered: boolean }): number {
  act(() =>
    root.render(
      <TableLayoutScope fill>
        <LoadingWhen loading>
          <GroupsLoadingTable tab="current" affected statusLocked={false} {...flags} />
        </LoadingWhen>
      </TableLayoutScope>,
    ),
  );
  return gridLoadingHeaderCells(container).length;
}

beforeEach(() => {
  stubLayoutApis();
  answerTableFlag('on');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useFeatureFlagsStore.getState().reset();
});

describe('GroupsLoadingTable', () => {
  it('draws the Source column with incident-source on, as the loaded list will', () => {
    const without = loadingColumns({ withSource: false, unanswered: false });

    expect(without).toBeGreaterThan(0);
    expect(loadingColumns({ withSource: true, unanswered: false })).toBe(without + 1);
  });

  it('leaves out Detected while incident-groups has not answered', () => {
    const answered = loadingColumns({ withSource: false, unanswered: false });

    expect(loadingColumns({ withSource: false, unanswered: true })).toBe(answered - 1);
  });
});
