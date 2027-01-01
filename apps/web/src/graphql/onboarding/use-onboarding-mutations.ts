/* oxlint-disable max-lines-per-function -- Over 150 lines in one function since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useCallback, useState } from 'react';
import { commitMutation, useRelayEnvironment } from 'react-relay';
import type { PayloadError } from 'relay-runtime';
import type { completeTenantOnboardingMutation as CompleteTenantType } from '@/__generated__/completeTenantOnboardingMutation.graphql';
import type { completeTenantOnboardingStepMutation as CompleteTenantStepType } from '@/__generated__/completeTenantOnboardingStepMutation.graphql';
import type { completeUserOnboardingMutation as CompleteUserType } from '@/__generated__/completeUserOnboardingMutation.graphql';
import type { completeUserOnboardingStepMutation as CompleteUserStepType } from '@/__generated__/completeUserOnboardingStepMutation.graphql';
import type { markUserOnboardingSetupSeenMutation as MarkSetupSeenType } from '@/__generated__/markUserOnboardingSetupSeenMutation.graphql';
import type { resetTenantOnboardingMutation as ResetTenantType } from '@/__generated__/resetTenantOnboardingMutation.graphql';
import type { resetUserOnboardingMutation as ResetUserType } from '@/__generated__/resetUserOnboardingMutation.graphql';
import type { setUserOnboardingTourDialogMutation as SetTourDialogType } from '@/__generated__/setUserOnboardingTourDialogMutation.graphql';
import type { skipOnboardingMutation as SkipOnboardingType } from '@/__generated__/skipOnboardingMutation.graphql';
import type { skipUserOnboardingMutation as SkipUserType } from '@/__generated__/skipUserOnboardingMutation.graphql';
import { clearGettingStartedView, resetGettingStartedView } from '@/app/(app)/mingo/tour/getting-started-view';
import { clearTourStarted } from '@/app/(app)/setup/lib/tour-state';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import type { TenantOnboardingStep, UserOnboardingStep } from '@/generated/schema-enums';
import type { Instant } from '@/lib/graphql-scalars';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import {
  type TenantOnboardingProgress,
  type UserOnboardingProgress,
  useOnboardingStore,
} from '@/stores/onboarding-store';
import { completeTenantOnboardingMutation } from './complete-tenant-onboarding-mutation';
import { completeTenantOnboardingStepMutation } from './complete-tenant-onboarding-step-mutation';
import { completeUserOnboardingMutation } from './complete-user-onboarding-mutation';
import { completeUserOnboardingStepMutation } from './complete-user-onboarding-step-mutation';
import { markUserOnboardingSetupSeenMutation } from './mark-user-onboarding-setup-seen-mutation';
import { resetTenantOnboardingMutation } from './reset-tenant-onboarding-mutation';
import { resetUserOnboardingMutation } from './reset-user-onboarding-mutation';
import { setUserOnboardingTourDialogMutation } from './set-user-onboarding-tour-dialog-mutation';
import { skipOnboardingMutation } from './skip-onboarding-mutation';
import { skipUserOnboardingMutation } from './skip-user-onboarding-mutation';

type TenantPayload = { completedSteps: readonly string[]; completed: boolean; completedAt?: Instant | null };
type UserPayload = TenantPayload & {
  skipped: boolean;
  skippedAt?: Instant | null;
  tourDialogId?: string | null;
  setupSeen: boolean;
};

function toTenant(payload: TenantPayload): TenantOnboardingProgress {
  return {
    completedSteps: [...payload.completedSteps] as TenantOnboardingStep[],
    completed: payload.completed,
    completedAt: payload.completedAt ?? null,
  };
}

function toUser(payload: UserPayload): UserOnboardingProgress {
  return {
    completedSteps: [...payload.completedSteps] as UserOnboardingStep[],
    completed: payload.completed,
    completedAt: payload.completedAt ?? null,
    skipped: payload.skipped,
    skippedAt: payload.skippedAt ?? null,
    tourDialogId: payload.tourDialogId ?? null,
    setupSeen: payload.setupSeen,
  };
}

/**
 * All onboarding mutations, each committing to the backend, mirroring the returned
 * progress into the onboarding store (so every onboarding surface refreshes in one
 * round-trip), and providing toast feedback.
 *
 * Uses `commitMutation` (not the `useMutation` hook) on purpose: several callers fire
 * a completion and immediately navigate away (e.g. "Save Customer" → /customers,
 * "Go to Devices" → /devices). `useMutation` disposes in-flight requests when its host
 * component unmounts, which would cancel the completion; `commitMutation` is decoupled
 * from the React lifecycle, and both the store and the toaster it writes to live at the
 * root layout, so the completion lands even after the page has changed.
 */
export function useOnboardingMutations() {
  const { toast } = useToast();
  const environment = useRelayEnvironment();
  const setTenant = useOnboardingStore(state => state.setTenant);
  const setUser = useOnboardingStore(state => state.setUser);
  const userId = useAuthStore(state => state.user?.id);
  const [pending, setPending] = useState(0);

  const begin = useCallback(() => setPending(count => count + 1), []);
  const finish = useCallback(() => setPending(count => Math.max(0, count - 1)), []);

  const onError = useCallback(
    (fallback: string) => (error: Error | PayloadError) => {
      finish();
      toast({ title: 'Error', description: error.message || fallback, variant: 'destructive' });
    },
    [finish, toast],
  );

  // Per-step completion is intentionally SILENT — no success toast. The badge/UI
  // flipping to "Complete" is feedback enough; a toast per step is noise. Toasts are
  // reserved for the whole-onboarding milestones (completeTenant/completeUser) and
  // skip/reset. Errors still toast.
  const completeTenantStep = useCallback(
    (step: TenantOnboardingStep, onSettled?: () => void) => {
      begin();
      commitMutation<CompleteTenantStepType>(environment, {
        mutation: completeTenantOnboardingStepMutation,
        variables: { step },
        onCompleted: res => {
          finish();
          setTenant(toTenant(res.completeTenantOnboardingStep));
          onSettled?.();
        },
        onError: err => {
          onError('Failed to update setup')(err);
          onSettled?.();
        },
      });
    },
    [environment, begin, finish, setTenant, onError],
  );

  // Fire-and-forget step completion for "open"/navigate actions (Go to …, View …,
  // Start …): the completion is a background side-effect of opening a page, not
  // something the user waits on. Unlike completeTenantStep/completeUserStep it does
  // NOT touch the pending counter (`isMutating`) and takes no `onSettled`, so NO
  // button anywhere shows a spinner — the store just updates when it lands. Errors
  // still toast.
  const completeTenantStepInBackground = useCallback(
    (step: TenantOnboardingStep) => {
      commitMutation<CompleteTenantStepType>(environment, {
        mutation: completeTenantOnboardingStepMutation,
        variables: { step },
        onCompleted: res => setTenant(toTenant(res.completeTenantOnboardingStep)),
        onError: err =>
          toast({ title: 'Error', description: err.message || 'Failed to update setup', variant: 'destructive' }),
      });
    },
    [environment, setTenant, toast],
  );

  const completeUserStepInBackground = useCallback(
    (step: UserOnboardingStep) => {
      commitMutation<CompleteUserStepType>(environment, {
        mutation: completeUserOnboardingStepMutation,
        variables: { step },
        onCompleted: res => setUser(toUser(res.completeUserOnboardingStep)),
        onError: err =>
          toast({ title: 'Error', description: err.message || 'Failed to update onboarding', variant: 'destructive' }),
      });
    },
    [environment, setUser, toast],
  );

  // Fire-and-forget whole-onboarding completion. The completed "victory" view (the
  // Initial Setup card / Get Started page, once every step is done) commits itself in
  // the background the moment it shows — no spinner, no success toast, because the big
  // "Setup Complete" banner IS the feedback. This is what makes any subsequent action
  // (reload, navigate away, the yellow CTA) find the onboarding already complete so the
  // surface clears from the menu. Mirrors completeTenantStepInBackground; errors toast.
  const completeTenantInBackground = useCallback(() => {
    commitMutation<CompleteTenantType>(environment, {
      mutation: completeTenantOnboardingMutation,
      variables: {},
      onCompleted: res => setTenant(toTenant(res.completeTenantOnboarding)),
      onError: err =>
        toast({ title: 'Error', description: err.message || 'Failed to complete setup', variant: 'destructive' }),
    });
  }, [environment, setTenant, toast]);

  // Silent per-step completion — see completeTenantStep. Only errors toast.
  const completeUserStep = useCallback(
    (step: UserOnboardingStep, onSettled?: () => void) => {
      begin();
      commitMutation<CompleteUserStepType>(environment, {
        mutation: completeUserOnboardingStepMutation,
        variables: { step },
        onCompleted: res => {
          finish();
          setUser(toUser(res.completeUserOnboardingStep));
          onSettled?.();
        },
        onError: err => {
          onError('Failed to update onboarding')(err);
          onSettled?.();
        },
      });
    },
    [environment, begin, finish, setUser, onError],
  );

  // See completeTenantInBackground — same fire-and-forget model for the Get Started tour.
  const completeUserInBackground = useCallback(() => {
    commitMutation<CompleteUserType>(environment, {
      mutation: completeUserOnboardingMutation,
      variables: {},
      onCompleted: res => {
        setUser(toUser(res.completeUserOnboarding));
        // The tour is over: the Getting Started block's remembered shape goes with it.
        clearGettingStartedView(userId);
      },
      onError: err =>
        toast({ title: 'Error', description: err.message || 'Failed to finish onboarding', variant: 'destructive' }),
    });
  }, [environment, setUser, toast, userId]);

  // The Mingo panel created the tour's conversation: remember it with the rest
  // of the user's progress, so another device finds the same conversation.
  // Fire-and-forget like the step completions; a repeat overwrites. Errors toast.
  const setTourDialogInBackground = useCallback(
    (dialogId: string) => {
      commitMutation<SetTourDialogType>(environment, {
        mutation: setUserOnboardingTourDialogMutation,
        variables: { dialogId },
        onCompleted: res => setUser(toUser(res.setUserOnboardingTourDialog)),
        onError: err =>
          toast({ title: 'Error', description: err.message || 'Failed to save the tour', variant: 'destructive' }),
      });
    },
    [environment, setUser, toast],
  );

  // The wizard showed its last screen ("You are ready to go" / "Everything is
  // set up"): the server remembers it, so no other browser or device of this
  // admin opens on that screen again. Fired on display, not on the button, and
  // idempotent on the server, so a repeat is harmless. Errors toast.
  const markSetupSeenInBackground = useCallback(() => {
    commitMutation<MarkSetupSeenType>(environment, {
      mutation: markUserOnboardingSetupSeenMutation,
      variables: {},
      onCompleted: res => setUser(toUser(res.markUserOnboardingSetupSeen)),
      onError: err =>
        toast({ title: 'Error', description: err.message || 'Failed to save setup progress', variant: 'destructive' }),
    });
  }, [environment, setUser, toast]);

  const skipUser = useCallback(
    (onDone?: () => void) => {
      begin();
      commitMutation<SkipUserType>(environment, {
        mutation: skipUserOnboardingMutation,
        variables: {},
        onCompleted: res => {
          finish();
          setUser(toUser(res.skipUserOnboarding));
          clearGettingStartedView(userId);
          onDone?.();
        },
        onError: onError('Failed to skip onboarding'),
      });
    },
    [environment, begin, finish, setUser, onError, userId],
  );

  // Fire-and-forget skip, for the tour's conversation archived while the tour
  // is on: the user set the tour aside, and "Reset Onboarding" brings it back.
  // No spinner and no success toast - the archive has its own. Errors toast.
  const skipUserInBackground = useCallback(() => {
    commitMutation<SkipUserType>(environment, {
      mutation: skipUserOnboardingMutation,
      variables: {},
      onCompleted: res => {
        setUser(toUser(res.skipUserOnboarding));
        clearGettingStartedView(userId);
      },
      onError: err =>
        toast({ title: 'Error', description: err.message || 'Failed to skip onboarding', variant: 'destructive' }),
    });
  }, [environment, setUser, toast, userId]);

  const resetUser = useCallback(
    (onDone?: () => void) => {
      begin();
      commitMutation<ResetUserType>(environment, {
        mutation: resetUserOnboardingMutation,
        variables: {},
        onCompleted: res => {
          finish();
          setUser(toUser(res.resetUserOnboarding));
          // The v2 tour's "started" marker is part of the user's progress too,
          // and the tour starts over as the list.
          clearTourStarted(userId);
          resetGettingStartedView(userId);
          toast({
            title: 'Onboarding reset',
            description: 'Your Get Started tour is available again.',
            variant: 'success',
          });
          onDone?.();
        },
        onError: onError('Failed to reset onboarding'),
      });
    },
    [environment, begin, finish, setUser, toast, onError, userId],
  );

  // Dev/QA tester shortcuts (flag `onboarding-skip`). The two fields exist in the
  // schema only where the flag is on, so a call that slips past the flag fails
  // validation with no data: the toast carries that GraphQL message, not relay's
  // "No data returned" wrapper, and nothing retries.
  const onDevError = useCallback(
    (fallback: string) => (error: Error) => {
      finish();
      toast({ title: 'Error', description: getRelayErrorMessage(error, fallback), variant: 'destructive' });
    },
    [finish, toast],
  );

  // Finishes the tenant Initial Setup and skips this user's Get Started in one
  // call: the same end state as walking the wizard and then skipping the tour.
  const skipOnboarding = useCallback(
    (onDone?: () => void) => {
      begin();
      commitMutation<SkipOnboardingType>(environment, {
        mutation: skipOnboardingMutation,
        variables: {},
        onCompleted: res => {
          finish();
          setTenant(toTenant(res.skipOnboarding.tenant));
          setUser(toUser(res.skipOnboarding.user));
          clearGettingStartedView(userId);
          onDone?.();
        },
        onError: onDevError('Failed to skip onboarding'),
      });
    },
    [environment, begin, finish, setTenant, setUser, onDevError, userId],
  );

  // Clears the tenant Initial Setup so the wizard can be walked again. The
  // user's Get Started record is untouched ("Reset Onboarding" is its reset).
  const resetTenant = useCallback(
    (onDone?: () => void) => {
      begin();
      commitMutation<ResetTenantType>(environment, {
        mutation: resetTenantOnboardingMutation,
        variables: {},
        onCompleted: res => {
          finish();
          setTenant(toTenant(res.resetTenantOnboarding));
          toast({
            title: 'Initial Setup reset',
            description: 'The setup wizard is available again.',
            variant: 'success',
          });
          onDone?.();
        },
        onError: onDevError('Failed to reset Initial Setup'),
      });
    },
    [environment, begin, finish, setTenant, toast, onDevError],
  );

  return {
    completeTenantStep,
    completeTenantStepInBackground,
    completeTenantInBackground,
    completeUserStep,
    completeUserStepInBackground,
    completeUserInBackground,
    setTourDialogInBackground,
    markSetupSeenInBackground,
    skipUser,
    skipUserInBackground,
    resetUser,
    skipOnboarding,
    resetTenant,
    isMutating: pending > 0,
  };
}
