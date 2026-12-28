/**
 * The notice row's button opens an edit-only page: with its requirement unmet (RBAC, CU-17tkuw6b73x) it is drawn
 * disabled, the reason read from the box around it; met, it is the plain link it was.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SoftwareNoticeBanner } from './software-notice-banner';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

function render(met?: boolean) {
  act(() =>
    root.render(
      <SoftwareNoticeBanner
        title="Auto-Update Disabled"
        description="Chrome updates only when you run Update Software."
        actionLabel="Settings"
        actionHref="/software/auto-update?id=s-1"
        actionRequires={met === undefined ? undefined : { met, reason: 'Needs Manage on Software' }}
      />,
    ),
  );
  return container.querySelector('a');
}

describe('SoftwareNoticeBanner', () => {
  it.each([undefined, true])('draws the button as a plain link when the requirement is %s', met => {
    const link = render(met);
    expect(link?.getAttribute('href')).toBe('/software/auto-update?id=s-1');
    expect(link?.getAttribute('aria-disabled')).toBeNull();
    expect(container.querySelector('span[tabindex="0"]')).toBeNull();
  });

  it('disables the button with the reason when the requirement is unmet', () => {
    const link = render(false);
    expect(link?.getAttribute('aria-disabled')).toBe('true');
    expect(link?.closest('span[tabindex="0"]')).not.toBeNull();
  });
});
