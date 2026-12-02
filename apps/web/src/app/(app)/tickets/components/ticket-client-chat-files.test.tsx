/**
 * The files the end user sent from Fae, in a ticket's Client Chat: the lib's thread draws them under their message, as
 * `ticket-details-view.tsx` wires it (the V2 appearance, the technician's side, `useSentChatFiles`), and a click opens
 * one through the ai-agent's signed links.
 */

import { CHAT_APPEARANCE, ChatAppearanceContext, ChatMessageList } from '@flamingo-stack/openframe-frontend-core';
import type { ChatMessage } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSentChatFiles } from '../../mingo/attachments/use-sent-chat-files';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiClient: api }));
vi.mock('@/lib/native-files', () => ({ downloadFileToDevice: vi.fn().mockResolvedValue('browser') }));

// The thread watches its content's size to stay pinned to the bottom; jsdom has no `ResizeObserver`, and nothing here
// depends on the measurement.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

const fromEndUser = (files: ChatMessage['metadata']): ChatMessage =>
  ({
    id: 'm-1',
    role: 'user',
    parts: [{ type: 'text', text: 'here are the logs' }],
    metadata: { authorType: 'client', authorName: 'Dana', ...files },
  }) as ChatMessage;

function ClientChatThread({ messages }: { messages: ChatMessage[] }) {
  const clientChatFiles = useSentChatFiles();
  return (
    <ChatAppearanceContext.Provider value={CHAT_APPEARANCE.V2}>
      <ChatMessageList
        messages={messages}
        dialogId="ticket-1"
        appearance={CHAT_APPEARANCE.V2}
        selfAuthorType="admin"
        nameEveryTurn={true}
        showAvatars={true}
        onOpenAttachment={clientChatFiles.onOpenAttachment}
        resolveAttachmentPreview={clientChatFiles.resolveAttachmentPreview}
      />
    </ChatAppearanceContext.Provider>
  );
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  api.get.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe("a ticket's Client Chat", () => {
  it("draws the end user's file under their message, and downloads it on a click", async () => {
    api.get.mockResolvedValue({ ok: true, status: 200, data: { downloadUrl: 'https://storage/notes.docx' } });
    const docx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    act(() =>
      root.render(
        <ClientChatThread
          messages={[fromEndUser({ openframeAttachments: [{ id: 'a1', name: 'notes.docx', mediaType: docx }] })]}
        />,
      ),
    );

    const open = container.querySelector<HTMLButtonElement>('button[aria-label="Open notes.docx"]');
    expect(open).not.toBeNull();
    await act(async () => open?.click());
    expect(api.get).toHaveBeenCalledWith('/chat/api/v1/chat-attachments/a1/download');
  });

  it('reads a sent PDF in a new tab opened by the click, pointed at its inline link', async () => {
    api.get.mockResolvedValue({ ok: true, status: 200, data: { previewUrl: 'https://storage/report.pdf' } });
    const tab = { opener: window as Window | null, location: { href: 'about:blank' }, close: vi.fn() };
    const windowOpen = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    act(() =>
      root.render(
        <ClientChatThread
          messages={[
            fromEndUser({ openframeAttachments: [{ id: 'a2', name: 'report.pdf', mediaType: 'application/pdf' }] }),
          ]}
        />,
      ),
    );

    await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="Open report.pdf"]')?.click());
    expect(windowOpen).toHaveBeenCalledWith('', '_blank');
    expect(api.get).toHaveBeenCalledWith('/chat/api/v1/chat-attachments/a2/preview');
    expect(tab.location.href).toBe('https://storage/report.pdf');
  });

  it("draws a sent image's picture from its inline link", async () => {
    api.get.mockResolvedValue({ ok: true, status: 200, data: { previewUrl: 'https://storage/screen.png' } });
    await act(async () =>
      root.render(
        <ClientChatThread
          messages={[fromEndUser({ openframeAttachments: [{ id: 'a3', name: 'screen.png', mediaType: 'image/png' }] })]}
        />,
      ),
    );

    expect(api.get).toHaveBeenCalledWith('/chat/api/v1/chat-attachments/a3/preview');
    expect(container.querySelector('img[src="https://storage/screen.png"]')).not.toBeNull();
  });
});
