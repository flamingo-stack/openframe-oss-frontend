/**
 * The Help Center grid's System Status card (CU-17tkuw6fcb8): the last card, opening the public
 * status page in a new tab, and absent on a self-hosted install, which that page does not cover.
 */
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { HelpCenterMenu } from './help-center-menu';

const mode = vi.hoisted(() => ({ oss: false }));
const legal = vi.hoisted(() => ({ isLoading: false }));

vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isOssTenantMode: () => mode.oss,
}));
vi.mock('@/app/hooks/use-is-mobile-shell', () => ({ useIsMobileShell: () => false }));
vi.mock('@flamingo-stack/openframe-frontend-core/components', async importOriginal => ({
  ...(await importOriginal<object>()),
  useLegalDocuments: () => ({
    documents: legal.isLoading
      ? []
      : [{ docType: 'security-policy', title: 'Security Policy', summary: 'How to report.' }],
    isLoading: legal.isLoading,
  }),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  ...(await importOriginal<object>()),
  LoadingWhen: ({ children }: { children: ReactNode }) => children,
}));

let container: HTMLDivElement;
let root: Root;

const cardLinks = () => Array.from(container.querySelectorAll('a'));
const statusLink = () => cardLinks().find(link => link.getAttribute('aria-label') === 'System Status') ?? null;

beforeEach(() => {
  container = document.createElement('div');
  root = createRoot(container);
  mode.oss = false;
  legal.isLoading = false;
});

afterEach(() => {
  act(() => {
    root.unmount();
    useFeatureFlagsStore.getState().reset();
  });
});

describe('HelpCenterMenu Security Stories card', () => {
  const storiesLink = () => cardLinks().find(link => link.getAttribute('aria-label') === 'Security Stories');

  it('is in the grid only where the flag is on', () => {
    act(() => root.render(<HelpCenterMenu />));
    expect(storiesLink()).toBeUndefined();
    act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'opensec', enabled: false }]));
    expect(storiesLink()).toBeUndefined();
    act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'opensec', enabled: true }]));
    expect(storiesLink()?.getAttribute('href')).toBe('/help-center/stories');
  });
});

describe('HelpCenterMenu System Status card', () => {
  it('is the last card and opens the status page in a new tab', () => {
    act(() => root.render(<HelpCenterMenu />));
    const link = statusLink();
    expect(link?.getAttribute('href')).toBe('https://status.openframe.ai/');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(cardLinks().at(-1)).toBe(link);
    expect(container.textContent).toContain('Service availability and incident history.');
  });

  it('keeps the in-app cards in the same tab', () => {
    act(() => root.render(<HelpCenterMenu />));
    const faqs = cardLinks().find(link => link.getAttribute('aria-label') === 'FAQs');
    expect(faqs?.getAttribute('target')).toBeNull();
  });

  it('draws its copy while the legal list loads', () => {
    legal.isLoading = true;
    act(() => root.render(<HelpCenterMenu />));
    expect(container.textContent).toContain('System Status');
    expect(container.textContent).toContain('Service availability and incident history.');
  });

  it('is absent on a self-hosted install', () => {
    mode.oss = true;
    act(() => root.render(<HelpCenterMenu />));
    expect(statusLink()).toBeNull();
    expect(container.textContent).not.toContain('System Status');
  });
});
