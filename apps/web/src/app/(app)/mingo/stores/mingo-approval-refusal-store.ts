import { create } from 'zustand';

/**
 * Why the server refused the last Approve of an approval request, by its id. The chat engine puts the card back to
 * waiting and the toast is gone in seconds; a card that draws a host editor (Mingo Memory's Remember and Forget) keeps
 * saying it under the editor. A new Approve of the same request clears it first.
 */
interface MingoApprovalRefusalState {
  refusals: Readonly<Record<string, Error>>;
  note: (requestId: string, error: Error) => void;
  clear: (requestId: string) => void;
}

export const useMingoApprovalRefusalStore = create<MingoApprovalRefusalState>()(set => ({
  refusals: {},
  note: (requestId, error) => set(state => ({ refusals: { ...state.refusals, [requestId]: error } })),
  clear: requestId =>
    set(state =>
      requestId in state.refusals
        ? { refusals: Object.fromEntries(Object.entries(state.refusals).filter(([id]) => id !== requestId)) }
        : state,
    ),
}));

/** The transport's side: an Approve that failed (`error`), or one on its way (no `error`). */
export function noteApprovalOutcome(requestId: string, error?: unknown): void {
  const { note, clear } = useMingoApprovalRefusalStore.getState();
  if (error === undefined) clear(requestId);
  else note(requestId, error instanceof Error ? error : new Error(String(error)));
}
