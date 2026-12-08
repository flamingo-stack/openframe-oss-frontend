'use client';

import type { MingoDialogNode } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { fetchQuery, useRelayEnvironment } from 'react-relay';
import type { insightChatPromptRelayQuery as InsightChatPromptQueryType } from '@/__generated__/insightChatPromptRelayQuery.graphql';
import { openMingoDialog } from '@/app/components/notifications/open-mingo-dialog';
import { insightChatPromptRelayQuery } from '@/graphql/insights/insight-chat-prompt-relay';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { toGlobalId } from '@/lib/relay-id';
import { useMingoLauncherStore } from '../../mingo/stores/mingo-launcher-store';
import { incidentMingoDraft, mingoIncidentId } from '../utils/fix-with-mingo-draft';
import type { IncidentRow } from '../utils/incident-transform';
import { refreshIncidentDialog } from './use-incident-dialogs';

/**
 * "Fix with Mingo": fetch the server's prompt for the incident and open a fresh
 * chat on Mingo's home with it prefilled — nothing sent. `pendingId` is the
 * incident whose prompt is in flight, for the button that started it.
 */
export function useFixWithMingo() {
  const environment = useRelayEnvironment();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const canOpenMingo = useMingoLauncherStore(state => state.dockMounted);
  const [pendingId, setPendingId] = useState<string | null>(null);
  // The state is for the buttons; the ref is the guard — two clicks in one
  // frame read the same stale state.
  const inFlightRef = useRef(false);

  const fixWithMingo = async (incident: IncidentRow) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    const chatIncidentId = mingoIncidentId(incident);
    setPendingId(chatIncidentId);
    try {
      const session = await refreshIncidentDialog(queryClient, chatIncidentId);
      if (session) {
        openMingoDialog(session.dialogId);
        return;
      }

      const promptId =
        incident.insightGroupId === null ? incident.id : toGlobalId('InsightGroup', incident.insightGroupId);
      const data = await fetchQuery<InsightChatPromptQueryType>(
        environment,
        insightChatPromptRelayQuery,
        { id: promptId },
        { fetchPolicy: 'network-only' },
      ).toPromise();
      if (data) {
        useMingoLauncherStore.getState().draftToMingo(incidentMingoDraft(data.insightChatPrompt, incident));
      }
    } catch (error) {
      toast({
        title: 'Error',
        description: getRelayErrorMessage(error, 'Failed to prepare the Mingo chat'),
        variant: 'destructive',
      });
    } finally {
      inFlightRef.current = false;
      setPendingId(null);
    }
  };

  return { fixWithMingo, pendingId, canOpenMingo };
}

/** What the Mingo button does and says — the Summary and the table row share one decision. */
export interface MingoAction {
  label: 'Fix with Mingo' | 'Open Mingo Session';
  onClick: () => void;
  disabled: boolean;
  loading: boolean;
}

type MingoControls = ReturnType<typeof useFixWithMingo>;

/**
 * `session`: the chat about the incident, null for none, undefined while the
 * lookup is pending or unavailable. The click checks again before opening a fresh draft.
 */
export function mingoActionFor(
  incident: IncidentRow,
  session: MingoDialogNode | null | undefined,
  { fixWithMingo, canOpenMingo, pendingId }: MingoControls,
): MingoAction {
  if (session) {
    return {
      label: 'Open Mingo Session',
      onClick: () => {
        openMingoDialog(session.dialogId);
      },
      // Also while another row's prompt is in flight: that draft, landing,
      // takes the user home to a new chat, away from the conversation just opened.
      disabled: !canOpenMingo || pendingId !== null,
      loading: false,
    };
  }
  return {
    label: 'Fix with Mingo',
    onClick: () => fixWithMingo(incident),
    disabled: !canOpenMingo || pendingId !== null,
    loading: pendingId === mingoIncidentId(incident),
  };
}
