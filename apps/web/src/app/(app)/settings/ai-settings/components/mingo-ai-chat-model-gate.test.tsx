import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import type { AgentAiConfig } from '../types/ai-settings';
import { MingoAiChatTab } from './mingo-ai-chat-tab';

const { toast, scrollToFirstInvalidField } = vi.hoisted(() => ({ toast: vi.fn(), scrollToFirstInvalidField: vi.fn() }));

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<object>()),
  useToast: () => ({ toast }),
}));
// jsdom has no layout, so the real helper finds no rendered field to focus.
vi.mock('@/lib/scroll-to-first-invalid-field', () => ({ scrollToFirstInvalidField }));
vi.mock('@/app/(app)/mingo/models/use-mingo-model-pricing', () => ({ useMingoModelPricing: vi.fn() }));
vi.mock('../hooks/use-supported-models', async importOriginal => ({
  ...(await importOriginal<object>()),
  useSupportedModels: () => ({
    modelsByProvider: {
      ANTHROPIC: [{ value: 'claude-test', label: 'Test Claude' }],
      OPENAI: [{ value: 'gpt-test', label: 'Test GPT' }],
    },
  }),
}));
vi.mock('../hooks/use-hub-default-quick-actions', () => ({
  useHubDefaultQuickActions: () => ({ loaded: true, actions: [] }),
}));
vi.mock('./ai-settings-quick-actions', () => ({
  MINGO_QUICK_ACTIONS_CONFIG: { agentSlug: 'mingo' },
  AiSettingsQuickActionsSection: () => <div>Mingo Quick Actions</div>,
}));
vi.mock('./ai-settings-quick-actions-editor', () => ({
  AiSettingsQuickActionsEditor: () => <div>Mingo Quick Actions</div>,
}));

const CONFIG: AgentAiConfig = {
  id: 'admin-config',
  agentType: 'ADMIN',
  llmProvider: 'ANTHROPIC',
  providerModel: 'claude-test',
  answerStyle: 'STANDARD',
  customPrompt: null,
  quickActionsIsDefault: true,
  quickActions: [],
  createdAt: '2026-11-17T12:00:00Z',
  updatedAt: null,
};
let root: Root;
let container: HTMLDivElement;
const submit = vi.fn();
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.clearAllMocks();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useFeatureFlagsStore.getState().reset();
  vi.unstubAllGlobals();
});
function render(flag: boolean | undefined, edit: boolean, config: AgentAiConfig | null = CONFIG) {
  useFeatureFlagsStore.setState({
    flags: flag === undefined ? {} : { 'ai-mingo-chat-model-selection': flag },
    isLoaded: true,
  });
  act(() => root.render(<MingoAiChatTab aiConfig={config} isEditMode={edit} onSubmit={submit} />));
}

describe('Mingo tenant default model settings', () => {
  it.each([true, false, undefined])('shows the saved default in view and edit mode with the per-chat flag %s', flag => {
    render(flag, false);
    expect(container.textContent).toContain('Default Model Provider');
    expect(container.textContent).toContain('Default Model');
    expect(container.textContent).toContain('Test Claude');
    render(flag, true);
    expect(container.querySelector('[role="combobox"][aria-label="Default Model Provider"]')).not.toBeNull();
    expect(container.querySelector('[role="combobox"][aria-label="Default Model"]')).not.toBeNull();
    expect(container.textContent).toContain('Test Claude');
    expect(container.textContent).toContain('Answer Style');
    expect(container.textContent).toContain('Mingo Quick Actions');
  });

  it.each([false, true])('stays in its loading state until the configuration arrives (edit=%s)', edit => {
    render(true, edit, null);
    expect(container.textContent).toContain('Default Model');
    expect(container.textContent).not.toContain('Test Claude');

    render(true, edit);
    expect(container.textContent).toContain('Test Claude');
  });

  it('opens the editor with the latest saved default', () => {
    const updatedConfig: AgentAiConfig = { ...CONFIG, llmProvider: 'OPENAI', providerModel: 'gpt-test' };
    render(false, false);
    render(false, false, updatedConfig);
    render(false, true, updatedConfig);

    expect(container.textContent).toContain('Test GPT');
  });

  it('leaves the saved model alone on submission when the default fields are untouched', async () => {
    render(true, true);
    await act(async () => {
      container.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ answerStyle: 'STANDARD', quickActionsIsDefault: true }),
    );
    expect(submit.mock.calls[0]?.[0]).not.toHaveProperty('llmProvider');
    expect(submit.mock.calls[0]?.[0]).not.toHaveProperty('providerModel');
  });

  it('sends the displayed default to create the first settings record', async () => {
    render(true, true, { ...CONFIG, id: '' });
    await act(async () => {
      container.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({
        llmProvider: 'ANTHROPIC',
        providerModel: 'claude-test',
        answerStyle: 'STANDARD',
        quickActionsIsDefault: true,
      }),
    );
  });

  it('explains why saving is blocked when the model is missing', async () => {
    render(true, true, { ...CONFIG, providerModel: '' });
    await act(async () => {
      container.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Check the settings fields', description: 'Provider model is required' }),
    );
    expect(submit).not.toHaveBeenCalled();
    expect(scrollToFirstInvalidField).toHaveBeenCalledOnce();
  });
});
