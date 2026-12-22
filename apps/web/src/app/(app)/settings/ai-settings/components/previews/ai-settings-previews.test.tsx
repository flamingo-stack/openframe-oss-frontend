/** The two AI Settings thumbnails and their modal, whose frame is shared with the Branding page. */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiSettingsPreviews } from './ai-settings-previews';

vi.mock('@/lib/native-back', () => ({ useNativeBackDismissible: () => {} }));
vi.mock('./fae-welcome-preview', () => ({
  FaeWelcomePreview: ({ variant }: { variant?: string }) => <p>welcome {variant}</p>,
}));
vi.mock('./fae-chat-preview', () => ({
  FaeChatPreview: ({ variant, brand }: { variant?: string; brand?: object }) => (
    <p>
      chat {variant} {brand ? 'branded' : 'plain'}
    </p>
  ),
}));

let container: HTMLDivElement;
let root: Root;

/** jsdom has none; the modal's tab bar watches its own width. */
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<AiSettingsPreviews assistantName="Bree" accentColor="#2BB3A3" />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const open = (label: string) =>
  act(() => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)?.click());
const modal = () => document.querySelector('[role="dialog"]')?.textContent ?? '';

describe('AiSettingsPreviews', () => {
  it('opens the chat at full size from its thumbnail, with no brand on it', () => {
    expect(modal()).toBe('');
    open('Open the chat preview at full size');
    expect(modal()).toContain('Assistant Preview');
    expect(modal()).toContain('chat full plain');
  });

  it('opens the welcome screen from its own', () => {
    open('Open the welcome screen preview at full size');
    expect(modal()).toContain('welcome full');
  });
});
