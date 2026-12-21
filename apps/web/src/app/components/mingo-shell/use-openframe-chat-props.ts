'use client';

import {
  type ChatContextPickerConfig,
  type EmbeddableChatProps,
  type MingoQuickAction,
  type QuickActionAccent,
  renderQuickActionIcon,
} from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useMemo } from 'react';
import { useMingoContextEntityTypes } from '@/app/(app)/mingo/context/context-sources';
import { CONTEXT_ITEMS_MAX } from '@/app/(app)/mingo/context/context-types';
import { renderMingoContextItem, renderMingoRecordChip } from '@/app/(app)/mingo/context/mention-chips/render-mention';
import { renderMingoContextItems } from '@/app/(app)/mingo/context/render-context-items';
import { useMingoContextMemory } from '@/app/(app)/mingo/context/use-context-memory';
import { MINGO_DIALOGS_PAGE_SIZE, type MingoUnifiedChat } from '@/app/(app)/mingo/hooks/use-mingo-unified-chat-state';
import { useOwnMingoQuickActions } from '@/app/(app)/mingo/hooks/use-own-mingo-quick-actions';
import {
  profilePageQuickActions,
  type ProfileQuickActionPage,
} from '@/app/(app)/monitoring/profiles/profile-quick-actions';
import type { AiQuickAction } from '@/app/(app)/settings/ai-settings/types/ai-settings';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { ASSISTANT_AGENT_SLUG } from '@/lib/assistant-agent';
import { getFullImageUrl } from '@/lib/image-url';

/**
 * The icon tint of every quick action in OpenFrame: the shell's grey, not an agent's accent, as the design's row draws
 * them (Figma `chat/dock`, node 4368:14042). A hub icon that sets its own colour keeps it.
 */
export const OPENFRAME_QUICK_ACTION_ACCENT = 'grey' satisfies QuickActionAccent;

/** An action the organization wrote, as the chat's chip. A click sends its instructions (the chat wires it). */
const chipOf = (action: AiQuickAction) => ({
  id: action.id,
  label: action.name,
  description: action.description,
  prompt: action.instructions,
  variant: 'outline' as const,
  icon: renderQuickActionIcon({
    name: action.iconName ?? undefined,
    url: action.iconUrl ?? undefined,
    props: action.iconProps ?? undefined,
    accent: OPENFRAME_QUICK_ACTION_ACCENT,
  }),
});

/**
 * What OpenFrame's chat can do, as `EmbeddableChat` props: the context picker, `@`,
 * the memory strip, quick actions, identity, the row status. The dialog actions are
 * the engine's (its config), and the engine reaches the panel through
 * `ChatEngineProvider`. The composer dock adds its own layout props on top.
 */
export type OpenframeChatProps = Pick<
  EmbeddableChatProps,
  | 'activeAgentSlug'
  | 'contextMemory'
  | 'contextPicker'
  | 'dialogStatusOf'
  | 'historyPageSize'
  | 'mingoWelcome'
  | 'pageQuickActions'
  | 'quickActionAccent'
  | 'renderContextItem'
  | 'renderRecordChip'
  | 'userAvatarUrl'
  | 'userDisplayName'
>;

/** Builds {@link OpenframeChatProps} from the session's chat state. */
export function useOpenframeChatProps({
  dialogStatusOf,
  profileQuickActionPage,
  profileQuickActionsLoading = false,
  auditQuickActions,
  auditQuickActionsLoading = false,
}: Pick<MingoUnifiedChat, 'dialogStatusOf'> & {
  profileQuickActionPage?: ProfileQuickActionPage;
  /** A profile page whose flag has not answered: the quick actions keep their loading form until it does. */
  profileQuickActionsLoading?: boolean;
  /** The Audit log tab's or an audit event page's prompts (`useAuditQuickActions`). */
  auditQuickActions?: readonly MingoQuickAction[];
  /** An audit log page whose flag has not answered. */
  auditQuickActionsLoading?: boolean;
}): OpenframeChatProps {
  // Signed-in user's display name for the chat header sub-line. The lib prefers
  // its server-resolved chat identity; this is the reliable host fallback (the
  // tenant identity route may not return a name) sourced from the auth store.
  const authUser = useAuthStore(s => s.user);
  const userDisplayName = useMemo(() => {
    if (!authUser) return undefined;
    const full = [authUser.firstName, authUser.lastName].filter(Boolean).join(' ').trim();
    return full || authUser.email?.trim() || undefined;
  }, [authUser]);
  // Header-avatar counterpart of the display name (New Chat compose view).
  const userAvatarUrl = getFullImageUrl(authUser?.image?.imageUrl, authUser?.image?.hash);

  // Entity-context picker config (the `+` "Assign Item" menu + `@` trigger).
  // Stable so the lib's composer doesn't re-derive its icon map each render:
  // the hook's list is memoized on the module flags, so the memo moves only
  // when a flag does. `renderMingoContextItems` maps each entity type to its data
  // component (Relay / TanStack hooks); the store-backed openView/recentViews
  // are folded in at send time by the unified hook.
  const entityTypes = useMingoContextEntityTypes();
  const contextPicker = useMemo<ChatContextPickerConfig>(
    () => ({
      entityTypes,
      renderItems: renderMingoContextItems,
      maxItems: CONTEXT_ITEMS_MAX,
    }),
    [entityTypes],
  );

  // Context-memory strip above the composer: the navigation history Mingo
  // carries on every message (current page + previously viewed entities), each
  // droppable from the `⋯` dropdown.
  const contextMemory = useMingoContextMemory();

  // The organization's own quick actions, when it wrote any; else the chat reads Mingo's from the hub, with the
  // playbooks of the page on screen.
  const { actions: ownActions, loading: ownActionsLoading } = useOwnMingoQuickActions();
  const ownQuickActions = ownActions?.map(chipOf);
  const pageQuickActions = profilePageQuickActions(profileQuickActionPage, ownQuickActions) ?? auditQuickActions;

  return {
    dialogStatusOf,
    // One page of the dialog list: the conversation lists' loading state draws this many rows.
    historyPageSize: MINGO_DIALOGS_PAGE_SIZE,
    // Signed-in user's name for the header sub-line under the chat title.
    // Fallback for the lib's server identity when the tenant identity route
    // returns no name — sourced from the host auth store.
    userDisplayName,
    userAvatarUrl,
    // Whose name, icon, greeting and quick actions the chat wears. Its engine is the session's (`ChatEngineProvider`).
    activeAgentSlug: ASSISTANT_AGENT_SLUG,
    mingoWelcome: {
      quickActions: ownQuickActions,
      quickActionsLoading: ownActionsLoading || profileQuickActionsLoading || auditQuickActionsLoading,
    },
    pageQuickActions,
    quickActionAccent: OPENFRAME_QUICK_ACTION_ACCENT,
    contextPicker,
    // Renders the chip of a record link (`[MacBook](record://device/<id>)`) in
    // a message as a self-fetching chip. Stable module-level fn so the message
    // memo holds.
    renderRecordChip: renderMingoRecordChip,
    // Renders a user's ATTACHED context chips (`contextItems`) as the SAME
    // self-fetching chips as inline mentions — so manually attached context
    // resolves its live name + link instead of the lib's label-only pill.
    renderContextItem: renderMingoContextItem,
    // Context memory (Figma 271:38656): the strip at the top of the composer
    // card naming what Mingo remembers from this session's navigation — the
    // open entity page plus the recently viewed ones — with a `⋯` dropdown
    // to review and forget individual entries. Replaces the old under-the-
    // header page-context banner. The strip self-hides when memory is empty.
    contextMemory,
  };
}
