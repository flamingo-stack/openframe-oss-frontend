/** A loading page title: the host's lines where the title wraps (a phone), one bar of a width of its own elsewhere. */
import { TitleBlock } from '@flamingo-stack/openframe-frontend-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { mount, unmountAll } from './live-table.fixtures';
import { useTitleSkeletonLines } from './use-title-skeleton-lines';

const content = vi.hoisted(() => ({ mdUp: undefined as boolean | undefined }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useContentMdUp: () => content.mdUp,
}));

const LINES = { phone: 2, md: 1, lg: 1 };

function LoadingTitle() {
  return <TitleBlock title="" loading titleSkeletonLines={useTitleSkeletonLines(LINES)} />;
}

/** The title's bar that states its own width, so it shows in a column sized by its text. */
const ownWidthBars = (mdUp: boolean | undefined) => {
  content.mdUp = mdUp;
  return mount(<LoadingTitle />).container.querySelectorAll('h1 > .w-48').length;
};

beforeEach(stubLayoutApis);
afterEach(unmountAll);

describe('useTitleSkeletonLines', () => {
  it('draws one bar with a width of its own from content-md up', () => {
    expect(ownWidthBars(true)).toBe(1);
  });

  it('draws the host’s lines on a phone, and before the width is known', () => {
    expect(ownWidthBars(false)).toBe(0);
    expect(ownWidthBars(undefined)).toBe(0);
  });
});
