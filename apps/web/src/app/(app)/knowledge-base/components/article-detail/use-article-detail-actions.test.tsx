/**
 * An article page's actions (RBAC, CU-17tkuw6b73x): without Manage on the knowledge base, Edit Article, Publish
 * Article, Unarchive and the menu's Archive, Move to Folder and Move to Draft carry the unmet requirement, so the lib
 * draws them disabled with the reason; with it, nothing changes.
 */
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { useArticleDetailActions } from './use-article-detail-actions';

const denied = vi.hoisted(() => new Set<string>());
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));
// A fragment reference IS its data here.
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useFragment: (_fragment: unknown, key: unknown) => key,
  useMutation: () => [() => {}, false],
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('../dialogs/archive-article-modal', () => ({ ArchiveArticleModal: () => null }));
vi.mock('../dialogs/move-to-folder-modal', () => ({ MoveToFolderModal: () => null }));
vi.mock('../dialogs/unarchive-article-modal', () => ({ UnarchiveArticleModal: () => null }));

afterEach(() => {
  unmountAll();
  denied.clear();
});

type Actions = ReturnType<typeof useArticleDetailActions>;

function read(status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'): Actions {
  let result: Actions | undefined;
  function Harness() {
    result = useArticleDetailActions({ id: 'a1', name: 'VPN setup', status } as never);
    return null;
  }
  act(() => void mount(<Harness />));
  return result as Actions;
}

const NEEDS = { met: false, reason: 'Needs KNOWLEDGE_BASE_MANAGE' };

describe('useArticleDetailActions', () => {
  it('requires Manage for Edit Article, Publish Article and the menu of a draft', () => {
    denied.add('KNOWLEDGE_BASE_MANAGE');
    const { actions, menuActions } = read('DRAFT');
    expect(actions.map(action => [action.label, action.requires])).toEqual([
      ['Edit Article', NEEDS],
      ['Publish Article', NEEDS],
    ]);
    expect(menuActions[0]?.requires).toEqual(NEEDS);
  });

  it('requires Manage for Unarchive on an archived article', () => {
    denied.add('KNOWLEDGE_BASE_MANAGE');
    const { actions } = read('ARCHIVED');
    expect(actions.map(action => [action.label, action.requires])).toEqual([['Unarchive', NEEDS]]);
  });

  it('leaves every action met with Manage', () => {
    const { actions, menuActions } = read('PUBLISHED');
    expect(actions.every(action => action.requires?.met)).toBe(true);
    expect(menuActions[0]?.requires?.met).toBe(true);
    expect(menuActions[0]?.items.map(item => item.label)).toEqual(['Archive', 'Move to Folder', 'Move to Draft']);
  });
});
