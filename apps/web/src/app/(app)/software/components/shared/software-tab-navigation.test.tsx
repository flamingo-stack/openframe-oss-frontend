/** The Software pages' tab strip: OS & Updates alone is stamped "Beta", and only a tenant with OS patching has it. */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { SoftwareTabNavigation } from './software-tab-navigation';

const gate = vi.hoisted(() => ({ value: 'on' as FeatureFlagGate }));
vi.mock('../os-updates/shared/use-os-patching-gate', () => ({ useOsPatchingGate: () => gate.value }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/software',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

// TabNavigation measures its tabs; jsdom has no ResizeObserver.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const tabs = (value: FeatureFlagGate) => {
  gate.value = value;
  act(() => root.render(<SoftwareTabNavigation activeTab="all" />));
  return [...container.querySelectorAll('button')].map(tab => tab.getAttribute('aria-label') ?? tab.textContent);
};

describe('SoftwareTabNavigation', () => {
  it('stamps OS & Updates Beta, and no other tab', () => {
    expect(tabs('on')).toEqual(['All Software', 'OS & Updates (Beta)', 'Software Actions', 'Vulnerabilities']);
  });

  it('has no OS & Updates without OS patching', () => {
    expect(tabs('off')).toEqual(['All Software', 'Software Actions', 'Vulnerabilities']);
  });
});
