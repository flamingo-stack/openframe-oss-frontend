import { NamedIcon } from '@flamingo-stack/openframe-frontend-core/components';
import type { ModelMenu } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { showToast } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import {
  type SupportedModelsByProvider,
  useSupportedModels,
} from '@/app/(app)/settings/ai-settings/hooks/use-supported-models';
import {
  LLM_PROVIDER_ICON,
  LLM_PROVIDER_LABEL,
  LLM_PROVIDER_OPTIONS,
} from '@/app/(app)/settings/ai-settings/utils/ai-settings-display';
import { type AiModel, useAiModelStatus } from '@/app/hooks/use-ai-model';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import {
  type DialogModel,
  type DialogModelChoice,
  dialogModelQueryKey,
  fetchDialogModel,
  updateDialogModel,
} from './dialog-model-api';
import styles from './mingo-model-change-toast.module.css';
import {
  comparisonDescription,
  comparisonOptions,
  comparisonPrices,
  ModelComparisonFooter,
  ModelComparisonRow,
} from './mingo-model-comparison';
import { useMingoModelDraftStore } from './mingo-model-draft-store';
import { MINGO_MODEL_FLAG } from './mingo-model-flag';
import { useMingoModelPricing } from './use-mingo-model-pricing';

const MODEL_CHANGES_CHANNEL = 'openframe:mingo-dialog-model-changes';

/** What of the chat decides whether its model can change now. */
export interface MingoModelChatState {
  activeDialogId: string | null;
  streamingPhase: string;
  archived: boolean;
  isCompacting: boolean;
}

export interface MingoModelSelection {
  gate: FeatureFlagGate;
  /** The model that answers this chat (a new chat: the draft's pick); null = the chat's own label stands. */
  current: DialogModel | null;
  /** The answering model's context, once the server said. */
  contextSize: number | null;
  /** The composer's model menu; null while the flag is off. While the flag is read, a locked, empty one: the row
   *  then has the trigger's height from the chat's first frame. */
  menu: ModelMenu | null;
  /** The chat's model is not known yet (the flag, or an open chat's saved model, is still read): the row draws its
   *  skeleton instead of a name that could be the wrong one. */
  loading?: boolean;
}

/** The menu's place while the flag is read: shut, with nothing in it, so the row is the trigger's height. */
const LOADING_MENU: ModelMenu = { disabled: true, groups: [] };

type ModelIdentity = Pick<AiModel, 'provider' | 'modelName'>;

function isSameModel(previous: ModelIdentity | null, next: ModelIdentity) {
  return previous !== null && previous.provider === next.provider && previous.modelName === next.modelName;
}

/** The model for one Mingo chat: read from the chat, picked from its composer; a new chat keeps its pick in a draft. */
export function useMingoModelSelection(chat: MingoModelChatState): MingoModelSelection {
  const gate = useFeatureFlagGate(MINGO_MODEL_FLAG);
  const enabled = gate === 'on';
  const { activeDialogId } = chat;
  const { modelsByProvider } = useSupportedModels();
  const { aiModel } = useAiModelStatus();
  const pricing = useMingoModelPricing(enabled);
  const draft = useMingoModelDraftStore(s => s.draft);
  const setDraft = useMingoModelDraftStore(s => s.setDraft);
  const queryClient = useQueryClient();
  const modelChanges = useRef<BroadcastChannel | null>(null);
  const { toast } = useToast();
  const showChange = (label: string) =>
    showToast({
      title: 'Chat model changed',
      description: `${label} answers from your next message. Your other chats keep their model.`,
      variant: 'success',
      className: styles.modelChangeToast,
    });

  useEffect(() => {
    if (!enabled || typeof BroadcastChannel === 'undefined') return undefined;

    const channel = new BroadcastChannel(MODEL_CHANGES_CHANNEL);
    modelChanges.current = channel;
    channel.onmessage = ({ data }) => {
      if (activeDialogId === null || data !== activeDialogId) return;
      const filters = { queryKey: dialogModelQueryKey(activeDialogId), exact: true };
      // Restart even an initial read that may have started before the other tab saved.
      void queryClient.cancelQueries(filters).then(() => queryClient.invalidateQueries(filters));
    };
    return () => {
      modelChanges.current = null;
      channel.close();
    };
  }, [activeDialogId, enabled, queryClient]);

  const query = useQuery({
    queryKey: dialogModelQueryKey(activeDialogId ?? ''),
    queryFn: () => fetchDialogModel(activeDialogId ?? ''),
    enabled: enabled && activeDialogId !== null,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  const mutation = useMutation({
    mutationFn: ({
      dialogId,
      model,
    }: {
      dialogId: string;
      model: DialogModelChoice | null;
      previousModel: ModelIdentity | null;
    }) => updateDialogModel(dialogId, model),
    onSuccess: (state, { dialogId, previousModel }) => {
      const queryKey = dialogModelQueryKey(dialogId);
      queryClient.setQueryData(queryKey, state);
      // A concurrent change in another tab can already have superseded this response.
      void queryClient.invalidateQueries({ queryKey, exact: true });
      modelChanges.current?.postMessage(dialogId);
      if (!isSameModel(previousModel, state.effectiveModel))
        showChange(labelOf(state.effectiveModel, modelsByProvider));
    },
    onError: error =>
      toast({
        title: 'Could not change chat model',
        description: error instanceof Error ? error.message : 'Please try again',
        variant: 'destructive',
      }),
  });

  if (!enabled) {
    // The flag is read after a reload, often after the chat has mounted: the row keeps the picker's height and draws
    // no name until the flag answers (on is the norm; off then drops to the name's line, as the dock's loading form).
    return gate === 'loading'
      ? { gate, current: null, contextSize: null, menu: LOADING_MENU, loading: true }
      : { gate, current: null, contextSize: null, menu: null };
  }

  const saved = activeDialogId ? query.data : undefined;
  const selected = activeDialogId ? (saved?.model ?? null) : draft;
  const current = activeDialogId ? (saved?.effectiveModel ?? null) : draft;
  // The tenant default fills a new chat only. A saved chat uses its own server-resolved model.
  const answering = activeDialogId === null ? (current ?? aiModel ?? null) : current;
  const selectionKnown = activeDialogId === null || saved !== undefined;
  const followsDefault = selectionKnown && selected === null;
  const locked =
    mutation.isPending ||
    (activeDialogId !== null && query.isPending) ||
    chat.streamingPhase !== 'idle' ||
    chat.archived ||
    chat.isCompacting;

  const choose = (model: DialogModel | null) => {
    if (locked || (model ? selectionKnown && isSameModel(answering, model) : followsDefault)) return;
    if (activeDialogId) {
      mutation.mutate({ dialogId: activeDialogId, model, previousModel: answering });
      return;
    }
    setDraft(model);
    const next = model ?? aiModel;
    if (next && !isSameModel(answering, next)) {
      showChange(model ? labelOf(model, modelsByProvider) : (aiModel?.displayName ?? next.modelName));
    }
  };

  return {
    gate,
    current: current && { ...current, displayName: labelOf(current, modelsByProvider) },
    contextSize: saved?.modelTokenBudget ?? null,
    // An open chat's own model is on its way: no fallback name in the meantime (an error ends the wait).
    loading: activeDialogId !== null && query.isPending,
    menu: {
      disabled: locked,
      mobileDrillDown: true,
      groups: [
        {
          separator: true,
          items: [
            {
              id: 'chat-model-default',
              label: followsDefault ? 'Using default model' : 'Use default model',
              disabled: followsDefault,
              onClick: () => choose(null),
            },
          ],
        },
        {
          items: LLM_PROVIDER_OPTIONS.flatMap(provider => {
            const options = modelsByProvider?.[provider] ?? [];
            if (options.length === 0) return [];
            return {
              id: `chat-model-${provider}`,
              label: LLM_PROVIDER_LABEL[provider],
              icon: <NamedIcon icon={LLM_PROVIDER_ICON[provider]} />,
              type: 'submenu' as const,
              submenuBoundary: 'viewport' as const,
              checked: answering?.provider === provider,
              submenuWidth: 440,
              footer: <ModelComparisonFooter pricing={pricing.shown} />,
              submenu: comparisonOptions(provider, options).map(option => {
                const model = { provider, modelName: option.value, displayName: option.label };
                const prices = pricing.shown
                  ? comparisonPrices(pricing.rateFor(provider, option.value), pricing.usdPerMillionOpenFrameTokens)
                  : null;
                return {
                  id: `chat-model-${provider}-${option.value}`,
                  label: option.label,
                  description: comparisonDescription(option.details, prices),
                  content: <ModelComparisonRow label={option.label} details={option.details} pricing={prices} />,
                  type: 'radio' as const,
                  checked: isSameModel(answering, model),
                  onClick: () => choose(model),
                };
              }),
            };
          }),
        },
      ],
    },
  };
}

function labelOf(model: DialogModel, modelsByProvider: SupportedModelsByProvider | undefined): string {
  return (
    model.displayName ??
    modelsByProvider?.[model.provider]?.find(option => option.value === model.modelName)?.label ??
    model.modelName
  );
}
