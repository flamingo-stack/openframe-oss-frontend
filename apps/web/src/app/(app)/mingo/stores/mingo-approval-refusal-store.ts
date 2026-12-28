import { create } from 'zustand';

const MAX_KEPT = 20;

/**
 * Why the server refused the last Approve of an approval request, by its id. The chat engine puts the card back to
 * waiting and the toast is gone in seconds; a card that draws a host editor (Mingo Memory's Remember and Forget) keeps
 * saying it under the editor. A new Approve or a Reject of the same request clears it.
 */
interface MingoApprovalRefusalState {
  refusals: Readonly<Record<string, Error>>;
  note: (requestId: string, error: Error) => void;
  clear: (requestId: string) => void;
}

export const useMingoApprovalRefusalStore = create<MingoApprovalRefusalState>()(set => ({
  refusals: {},
  // The newest few only: a refusal the approver walked away from (another chat, a reject elsewhere) is not kept for
  // the life of a desktop session.
  note: (requestId, error) =>
    set(state => ({
      refusals: Object.fromEntries([
        ...Object.entries(state.refusals)
          .filter(([id]) => id !== requestId)
          .slice(-(MAX_KEPT - 1)),
        [requestId, error],
      ]),
    })),
  clear: requestId =>
    set(state =>
      requestId in state.refusals
        ? { refusals: Object.fromEntries(Object.entries(state.refusals).filter(([id]) => id !== requestId)) }
        : state,
    ),
}));

/** The transport's side: an Approve that failed (`error`), or an answer on its way (no `error`: Approve or Reject). */
export function noteApprovalOutcome(requestId: string, error?: unknown): void {
  const { note, clear } = useMingoApprovalRefusalStore.getState();
  if (error === undefined) clear(requestId);
  else note(requestId, error instanceof Error ? error : new Error(String(error)));
}
