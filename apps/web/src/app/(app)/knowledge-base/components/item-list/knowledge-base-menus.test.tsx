/**
 * The knowledge base's change actions (RBAC, CU-17tkuw6b73x): without Manage on the knowledge base, New Folder, Add
 * Article (with its Generate with AI half) and every row of a folder's and an article's menu are drawn disabled with
 * the reason; the Archive link stays a link. With it, they are as before.
 */
import {
  type ActionRequirement,
  ActionsMenuDropdown,
  PageActions,
  type SplitButtonIconAction,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { ArchivedArticleActionsCell } from '../archive/archived-article-actions-cell';
import { folderMenuGroups } from './folder-menu';
import { articleMenuGroups } from './knowledge-base-item-actions-cell';
import { pageActions } from './knowledge-base-view';

// The modules read fragments the builders never touch: the tag only has to evaluate.
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useFragment: (_fragment: unknown, key: unknown) => key,
  useLazyLoadQuery: () => ({}),
  useMutation: () => [() => {}, false],
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/knowledge-base',
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(unmountAll);

const UNMET: ActionRequirement = { met: false, reason: 'Needs Manage on Knowledge base' };
const MET: ActionRequirement = { met: true, reason: 'Needs Manage on Knowledge base' };
const GENERATE: SplitButtonIconAction = { icon: <span />, 'aria-label': 'Generate with AI', onClick: vi.fn() };

function button(container: HTMLElement, label: string) {
  return [...container.querySelectorAll('button')].find(b => b.textContent?.trim() === label);
}

/** Opens a ⋯ menu the way a keyboard does, and returns its rows. */
function openMenu(container: HTMLElement): Element[] {
  const trigger = container.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]');
  act(() => {
    trigger?.focus();
    trigger?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  return [...document.querySelectorAll('[role="menuitem"]')];
}

describe('the knowledge base header actions', () => {
  it('draws New Folder and Add Article disabled with the reason without Manage, and keeps the Archive link', () => {
    const actions = pageActions(null, vi.fn(), false, GENERATE, UNMET);
    expect(actions.find(a => a.label === 'Archive')?.requires).toBeUndefined();

    const { container } = mount(<PageActions variant="primary-buttons" actions={actions} />);
    expect(button(container, 'New Folder')?.disabled).toBe(true);
    expect(actions.find(a => a.label === 'Add Article')?.requires).toBe(UNMET);
  });

  it('draws them as before with Manage', () => {
    const onNewFolder = vi.fn();
    const { container } = mount(
      <PageActions variant="primary-buttons" actions={pageActions('f1', onNewFolder, false, GENERATE, MET)} />,
    );
    const newFolder = button(container, 'New Folder');
    expect(newFolder?.disabled).toBe(false);
    act(() => newFolder?.click());
    expect(onNewFolder).toHaveBeenCalledTimes(1);
  });
});

describe('the folder and article row menus', () => {
  it.each([
    ['a folder', folderMenuGroups(vi.fn(), UNMET), ['Rename', 'Move folder', 'Delete']],
    ['an article', articleMenuGroups('a1', vi.fn(), UNMET), ['Edit', 'Move to folder', 'Archive']],
  ])('draws every row of %s disabled with the reason without Manage', (_, groups, labels) => {
    const { container } = mount(<ActionsMenuDropdown groups={groups} />);
    const rows = openMenu(container);
    expect(rows).toHaveLength(labels.length);
    for (const row of rows) {
      expect(row.getAttribute('aria-disabled')).toBe('true');
      expect(row.textContent).toContain('Needs Manage on Knowledge base');
    }
  });

  it('opens the dialog from a folder row with Manage', () => {
    const onOpen = vi.fn();
    const { container } = mount(<ActionsMenuDropdown groups={folderMenuGroups(onOpen, MET)} />);
    const rename = openMenu(container).find(row => row.textContent?.startsWith('Rename'));
    expect(rename?.getAttribute('aria-disabled')).not.toBe('true');
    act(() => (rename as HTMLElement).click());
    expect(onOpen).toHaveBeenCalledWith('rename');
  });
});

describe('the archived article row menu', () => {
  it('draws Unarchive disabled with the reason without Manage', () => {
    const onUnarchive = vi.fn();
    const { container } = mount(<ArchivedArticleActionsCell onUnarchive={onUnarchive} requires={UNMET} />);
    const [unarchive] = openMenu(container);
    expect(unarchive?.getAttribute('aria-disabled')).toBe('true');
    expect(unarchive?.textContent).toContain('Needs Manage on Knowledge base');
  });

  it('unarchives with Manage', () => {
    const onUnarchive = vi.fn();
    const { container } = mount(<ArchivedArticleActionsCell onUnarchive={onUnarchive} requires={MET} />);
    const [unarchive] = openMenu(container);
    act(() => (unarchive as HTMLElement).click());
    expect(onUnarchive).toHaveBeenCalledTimes(1);
  });
});
