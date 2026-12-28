/**
 * Mingo's own settings as the chat reads them (RBAC, CU-17tkuw6b73x): its default model and its quick actions need View
 * on Settings. Without it neither is asked for, and the chat goes on with OpenFrame's; while `/me` is read neither is
 * known yet, so nobody sees OpenFrame's actions a moment before the organization's own.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useOwnMingoQuickActions } from '@/app/(app)/mingo/hooks/use-own-mingo-quick-actions';
import { useAiModelStatus } from './use-ai-model';

const settings = vi.hoisted(() => ({ view: 'allowed', asked: vi.fn() }));
vi.mock('./use-permission-gate', () => ({
  usePermissionGate: (permission: string) => (permission === 'SETTINGS_VIEW' ? settings.view : 'denied'),
}));
vi.mock('@/app/(app)/settings/ai-settings/hooks/use-agent-ai-config', () => ({
  useAdminAiConfig: ({ enabled = true }: { enabled?: boolean } = {}) => {
    settings.asked(enabled);
    const config = {
      llmProvider: 'ANTHROPIC',
      providerModel: 'example',
      quickActionsIsDefault: false,
      quickActions: [{ id: 'own', name: 'Our action' }],
    };
    return { config: enabled ? config : null, isLoading: false };
  },
}));
vi.mock('@/app/(app)/settings/ai-settings/hooks/use-supported-models', () => ({
  getProviderModelLabel: () => 'Example',
  useSupportedModels: () => ({ modelsByProvider: {}, isLoading: false }),
}));

interface Read {
  model: ReturnType<typeof useAiModelStatus>;
  actions: ReturnType<typeof useOwnMingoQuickActions>;
}

function read(view: string): Read {
  settings.view = view;
  const seen: Read[] = [];
  function Probe({ onRender }: { onRender: (value: Read) => void }) {
    onRender({ model: useAiModelStatus(), actions: useOwnMingoQuickActions() });
    return null;
  }
  const root = createRoot(document.createElement('div'));
  act(() => root.render(<Probe onRender={value => seen.push(value)} />));
  act(() => root.unmount());
  return seen[seen.length - 1];
}

describe("Mingo's own settings", () => {
  beforeEach(() => settings.asked.mockClear());

  it('are read with View on Settings', () => {
    const { model, actions } = read('allowed');
    expect(model).toEqual({
      aiModel: { provider: 'ANTHROPIC', modelName: 'example', displayName: 'Example' },
      isLoading: false,
    });
    expect(actions).toEqual({ actions: [{ id: 'own', name: 'Our action' }], loading: false });
  });

  it("are not asked for without it: no model named, OpenFrame's actions, nothing left loading", () => {
    const { model, actions } = read('denied');
    expect(model).toEqual({ aiModel: null, isLoading: false });
    expect(actions).toEqual({ actions: undefined, loading: false });
    expect(settings.asked).not.toHaveBeenCalledWith(true);
  });

  it('are loading, and not asked for, while the permission is read', () => {
    const { model, actions } = read('loading');
    expect(model.isLoading).toBe(true);
    expect(actions.loading).toBe(true);
    expect(settings.asked).not.toHaveBeenCalledWith(true);
  });
});
