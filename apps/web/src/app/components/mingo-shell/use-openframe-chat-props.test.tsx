/**
 * What OpenFrame's chat can do, as the dock hands it to `EmbeddableChat`: the row status
 * glyphs, and quick actions whose instructions go into the
 * composer. "What to ask Mingo?" is the hub's `/what-can-you-do` command (listed in the runtime's `commandsUrl`
 * catalog), not a prop. The session's engine and its dialog actions reach the panel through
 * `ChatEngineProvider`, not as props.
 */

import { act, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeFakeChat } from '@/app/(app)/mingo/providers/__tests__/fake-mingo-chat';
import type { ProfileQuickActionPage } from '@/app/(app)/monitoring/profiles/profile-quick-actions';
import { type OpenframeChatProps, useOpenframeChatProps } from './use-openframe-chat-props';

vi.mock('@flamingo-stack/openframe-frontend-core/components/chat', () => ({
  getAgentAccent: () => 'mingo',
  renderQuickActionIcon: () => null,
}));
vi.mock('@/app/(app)/help-center/endpoints', () => ({ KNOWLEDGE_BASE_ROUTE: '/help-center/knowledge-base' }));
vi.mock('@/app/(app)/mingo/hooks/use-mingo-unified-chat-state', () => ({ MINGO_DIALOGS_PAGE_SIZE: 20 }));
vi.mock('@/app/(app)/mingo/context/context-sources', () => ({ useMingoContextEntityTypes: () => [] }));
vi.mock('@/app/(app)/mingo/context/mention-chips/render-mention', () => ({
  renderMingoContextItem: () => null,
  renderMingoRecordChip: () => null,
}));
vi.mock('@/app/(app)/mingo/context/render-context-items', () => ({ renderMingoContextItems: () => null }));
vi.mock('@/app/(app)/mingo/context/use-context-memory', () => ({ useMingoContextMemory: () => undefined }));
vi.mock('@/app/(app)/mingo/hooks/use-mingo-quick-actions', () => ({
  useMingoQuickActions: () => ({
    actions: [
      { id: 'qa-1', name: 'Disk cleanup', instructions: 'Free up disk space' },
      { id: 'qa-2', name: 'Check this file', instructions: 'Generic file check' },
    ],
    loading: false,
  }),
}));
vi.mock('@/app/(auth)/auth/stores/auth-store', () => ({
  useAuthStore: (select: (state: { user: { firstName: string; lastName: string } }) => unknown) =>
    select({ user: { firstName: 'Ann', lastName: 'Lee' } }),
}));
vi.mock('@/lib/image-url', () => ({ getFullImageUrl: () => undefined }));

const chat = makeFakeChat({ activeDialogId: 'd-1' });

let container: HTMLDivElement;
let root: Root;
const seen: { props: OpenframeChatProps | null } = { props: null };

function Probe({ page }: { page?: ProfileQuickActionPage }) {
  const props = useOpenframeChatProps({ dialogStatusOf: chat.dialogStatusOf, profileQuickActionPage: page });
  useLayoutEffect(() => {
    seen.props = props;
  });
  return null;
}

beforeEach(() => {
  seen.props = null;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<Probe />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('useOpenframeChatProps', () => {
  it('hands the chat the row status, and no engine or What to ask of its own', () => {
    expect(seen.props).toMatchObject({
      dialogStatusOf: chat.dialogStatusOf,
      modes: {},
      userDisplayName: 'Ann Lee',
    });
    expect(seen.props).not.toHaveProperty('whatToAsk');
    expect(seen.props).not.toHaveProperty('mingoState');
    expect(seen.props).not.toHaveProperty('mingoDialogCapabilities');
  });

  it("hands the chat each quick action's instructions, which it puts into its composer", () => {
    const [action] = seen.props?.mingoWelcome?.quickActions ?? [];
    expect(action).toMatchObject({ id: 'qa-1', label: 'Disk cleanup', prompt: 'Free up disk space' });
    // The chat wires the click itself; the chips send nothing of their own.
    expect(action?.onClick).toBeUndefined();
  });

  it('keeps the tenant chip and distinguishes the Windows MDM file action when the labels collide', () => {
    act(() => root.render(<Probe page="new" />));

    const actions = seen.props?.mingoWelcome?.quickActions ?? [];
    expect(actions.map(action => action.label)).toEqual([
      'Write it with Mingo',
      'Check this file (Windows MDM)',
      'Explain a setting',
      'Disk cleanup',
      'Check this file',
    ]);
    expect(actions.find(action => action.id === 'qa-2')).toMatchObject({
      label: 'Check this file',
      prompt: 'Generic file check',
    });
  });

  it.each([
    [
      'list',
      ['Create a profile', 'Why did a profile fail?', 'Which devices are still pending?', 'Check disk encryption'],
    ],
    ['edit', ['Check this file (Windows MDM)', 'Explain a setting']],
    ['detail', ['Why did this profile fail?', 'Explain this profile', 'Which devices are still pending?']],
  ] satisfies Array<[ProfileQuickActionPage, string[]]>)(
    'adds the expected actions on the %s screen',
    (page, labels) => {
      act(() => root.render(<Probe page={page} />));

      expect(seen.props?.mingoWelcome?.quickActions?.map(action => action.label)).toEqual([
        ...labels,
        'Disk cleanup',
        'Check this file',
      ]);
    },
  );
});
