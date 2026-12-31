'use client';

import { AgentMark } from '@flamingo-stack/openframe-frontend-core/components';
import { OpenFrameDropOverlay } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { PageBreadcrumbs } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { useMdUp } from '@flamingo-stack/openframe-frontend-core/hooks';
import type { MouseEvent } from 'react';
import { useDockFileDropZone } from '@/app/components/mingo-shell/dock-file-drop';
import { useMingoSheetStore } from '@/app/components/mingo-shell/mingo-sheet-store';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';
import { GreetingText, useGreeting } from './mingo-home-greeting';
import { PinnedCommandButtons } from './pinned-command-buttons';

/**
 * Mingo's home (`/mingo`), what "New chat" opens: the greeting in the middle of the page
 * and what the hub pins under it ("What to ask?", `PinnedCommandButtons`), and under the
 * page the shell's docked composer with Mingo's quick actions over it
 * (the chat's own, `composerQuickActions`), always on a new chat. The fleet overview is the dashboard's
 * (`MingoDashboard`).
 *
 * The greeting and the button carry Mingo's mark from its identity (`AgentMark`), as every
 * Mingo icon does: one icon, set on the server, the same everywhere. Until the identities
 * land both keep their mark's box, so nothing moves when it is drawn.
 *
 * On a phone, reached from the chat list over a page (`newChatPage`), the breadcrumbs read
 * "Chats / New chat": "Chats" leads back there with the list open over it again, the screen
 * "Start New Chat" was pressed on; out of the flow, so the greeting stays put.
 *
 * Files dropped anywhere on it join the composer's tray, as on an open chat's thread
 * (`useDockFileDropZone`).
 */
export function MingoNewChat({ live = true }: { live?: boolean } = {}) {
  const greeting = useGreeting();
  const phone = useMdUp() === false;
  const newChatPage = useMingoSheetStore(s => s.newChatPage);
  const showListAfterNavigation = useMingoSheetStore(s => s.showListAfterNavigation);
  const toPage = useSafeBack(newChatPage ?? routes.dashboard);
  const dropZone = useDockFileDropZone();
  const toChats = (event: MouseEvent) => {
    event.preventDefault();
    showListAfterNavigation();
    toPage();
  };

  return (
    <div
      {...dropZone.handlers}
      className="relative flex min-h-full flex-col items-center justify-center px-[var(--spacing-system-l)] py-[var(--spacing-system-xl)] text-center"
    >
      <OpenFrameDropOverlay visible={dropZone.dragging} />
      {phone && newChatPage && (
        <PageBreadcrumbs
          size="page"
          parents={[{ label: 'Chats', href: newChatPage, onClick: toChats }]}
          current="New chat"
          className="absolute inset-x-[var(--spacing-system-l)] top-[var(--spacing-system-xs)]"
        />
      )}
      <div className="flex items-center justify-center gap-[var(--spacing-system-m)]">
        <AgentMark agent="mingo" className="size-8 shrink-0 content-md:size-10" />
        <h1 className="min-w-0 break-words text-ods-text-primary text-h2">
          <GreetingText greeting={greeting} />
        </h1>
      </div>
      <p className="mt-[var(--spacing-system-m)] text-ods-text-primary text-h4">
        What needs doing across your fleet today?
      </p>
      <p className="mt-[var(--spacing-system-xs)] max-w-[560px] text-ods-text-secondary text-h6">
        Start with a quick action, or tell Mingo what needs to happen across your devices.
      </p>
      <PinnedCommandButtons live={live} className="mt-[var(--spacing-system-l)]" />
    </div>
  );
}
