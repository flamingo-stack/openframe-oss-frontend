import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ShellKind } from './platform';
import { useBillingHiddenAnswer, useIsBillingHidden, useIsBillingReadOnly } from './use-billing-visibility';

const shell = vi.hoisted(() => ({ kind: 'web' as ShellKind }));
vi.mock('./platform', () => ({
  shellKind: () => shell.kind,
  isMobileShell: () => shell.kind === 'mobile',
  isDesktopShell: () => shell.kind === 'desktop',
}));

function Probe() {
  return <span>{`${useIsBillingHidden()}:${useIsBillingReadOnly()}:${String(useBillingHiddenAnswer())}`}</span>;
}

function renderInShell(kind: ShellKind): string {
  shell.kind = kind;
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() => root.render(<Probe />));
  const text = container.textContent ?? '';
  act(() => root.unmount());
  return text;
}

afterEach(() => {
  shell.kind = 'web';
});

describe('the billing tier, safe to branch on in render', () => {
  it.each([
    ['web', 'false:false:false'],
    ['desktop', 'false:true:false'],
    ['mobile', 'true:false:true'],
  ] as const)('is billing-visibility.ts’s answer in the %s shell', (kind, expected) => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    expect(renderInShell(kind)).toBe(expected);
  });

  it('is the web’s in the server’s markup, with no answer for a page that must not guess', () => {
    shell.kind = 'mobile';
    expect(renderToString(<Probe />)).toContain('false:false:null');
  });
});
