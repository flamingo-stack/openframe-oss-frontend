import { TitleBlock } from '@flamingo-stack/openframe-frontend-core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { mount, unmountAll } from './live-table.fixtures';
import { PENDING_PAGE_MENU, RowMenuPending } from './row-menu-pending';

beforeEach(stubLayoutApis);
afterEach(unmountAll);

describe('a menu whose subject is still read', () => {
  it('draws the row’s "…" in an inert box: not a Tab stop, and it opens nothing', () => {
    const { container } = mount(<RowMenuPending />);

    expect(container.querySelectorAll('button')).toHaveLength(1);
    expect(container.querySelector('button')?.closest('[inert]')).not.toBeNull();
  });

  it('draws the host’s own trigger where the loaded row has one', () => {
    const { container } = mount(<RowMenuPending trigger={<button type="button">bare</button>} />);

    expect(container.textContent).toBe('bare');
    expect(container.querySelector('button')?.closest('[inert]')).not.toBeNull();
  });

  it('gives a loading page header its "…" without showing the placeholder item', () => {
    const header = (menu?: typeof PENDING_PAGE_MENU) =>
      mount(<TitleBlock title="Device" actions={[]} menuActions={menu} loadingActions actionsVariant="icon-buttons" />)
        .container;

    expect(header().querySelectorAll('button')).toHaveLength(0);
    const { length } = header(PENDING_PAGE_MENU).querySelectorAll('button');
    expect(length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain('Loading');
  });
});
