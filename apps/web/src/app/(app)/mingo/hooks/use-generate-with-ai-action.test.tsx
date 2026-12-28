/**
 * "Generate with AI", the Mingo segment of a create button: Mingo's mark from its identity, in
 * the button's own colour, opening Mingo on a chat created with the intent.
 */

import { AgentMark } from '@flamingo-stack/openframe-frontend-core/components';
import type { ActionRequirement, SplitButtonIconAction } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act, isValidElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DIALOG_INTENT } from '../../tickets/constants';
import { useMingoLauncherStore } from '../stores/mingo-launcher-store';
import { useGenerateWithAiAction } from './use-generate-with-ai-action';

// RBAC (CU-17tkuw6b73x): everything is allowed unless a test denies its permission.
const denied = vi.hoisted(() => new Set<string>());
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).allowedBut(denied),
);

const latest: { action: SplitButtonIconAction | null | undefined } = { action: null };
/** The segment as a create button wires it: its click and its disabled state on a button. */
function Probe({ requires }: { requires?: ActionRequirement }) {
  const action = useGenerateWithAiAction(DIALOG_INTENT.CREATE_KB_ARTICLE, requires);
  useEffect(() => {
    latest.action = action;
  });
  return (
    <button type="button" onClick={action?.onClick} disabled={action?.disabled}>
      {action?.icon}
    </button>
  );
}

let container: HTMLDivElement;
let root: Root;
const render = (requires?: ActionRequirement) => act(() => root.render(<Probe requires={requires} />));
const action = () => {
  if (!latest.action) throw new Error('the hook did not run');
  return latest.action;
};

beforeEach(() => {
  latest.action = null;
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  denied.clear();
  useMingoLauncherStore.setState({ dockMounted: false });
});

describe('useGenerateWithAiAction', () => {
  it("draws Mingo's identity mark in the button's own colour, as every Mingo icon", () => {
    render();
    const { icon } = action();
    expect(isValidElement(icon) && icon.type).toBe(AgentMark);
    expect(isValidElement<{ agent: string; color?: string }>(icon) && icon.props).toMatchObject({
      agent: 'mingo',
      color: 'currentColor',
    });
  });

  it('opens Mingo on a chat with the intent, and is inert while no chat can take it', () => {
    const startIntentChat = vi.fn();
    useMingoLauncherStore.setState({ dockMounted: false, startIntentChat });
    render();
    expect(action().disabled).toBe(true);

    act(() => useMingoLauncherStore.setState({ dockMounted: true }));
    expect(action().disabled).toBe(false);
    act(() => container.querySelector('button')?.click());
    expect(startIntentChat).toHaveBeenCalledWith(DIALOG_INTENT.CREATE_KB_ARTICLE);
  });

  it("is inert when the create button's requirement is unmet, so Mingo creates nothing for a read-only role", () => {
    useMingoLauncherStore.setState({ dockMounted: true });
    render({ met: false, reason: 'Needs Manage on Knowledge base' });
    expect(action().disabled).toBe(true);
    render({ met: true, reason: 'Needs Manage on Knowledge base' });
    expect(action().disabled).toBe(false);
  });

  it('is not there for a person without Mingo: the create button stands alone', () => {
    denied.add('MINGO_VIEW');
    useMingoLauncherStore.setState({ dockMounted: true });
    render();
    expect(latest.action).toBeUndefined();
  });
});
