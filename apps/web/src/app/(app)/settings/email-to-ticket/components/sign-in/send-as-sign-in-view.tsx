'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  HourglassIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Alert, Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ComponentType, ReactNode } from 'react';
import { SEND_AS_INTRO, type SendAsAlertCopy } from '../../utils/send-as-presentation';

export type SendAsAlertTone = 'success' | 'error' | 'progress';

export interface SendAsAlert extends SendAsAlertCopy {
  tone: SendAsAlertTone;
  /** Sign Out sits on the granted and the denied alert (F20, F83). */
  signOut: boolean;
}

interface ToneLook {
  variant: 'error' | 'warning' | undefined;
  className?: string;
  Icon: ComponentType<{ size?: number; 'aria-hidden'?: boolean }>;
  /** A refusal interrupts; granted and checking are standing states, read when reached (as `AttentionAlert` does). */
  role: 'alert' | 'status';
}

// ODS's Alert has no success variant: the granted alert takes the success tokens itself (Figma 4527-132509). Each tone
// has its own mark: a check for granted, the warning triangle for a refusal, an hourglass while it is checked.
const TONE_LOOK: Record<SendAsAlertTone, ToneLook> = {
  success: {
    variant: undefined,
    className: 'border-transparent bg-ods-success-secondary text-ods-success',
    Icon: CheckCircleIcon,
    role: 'status',
  },
  error: { variant: 'error', Icon: AlertTriangleIcon, role: 'alert' },
  progress: { variant: 'warning', Icon: HourglassIcon, role: 'status' },
};

interface SendAsSignInViewProps {
  /** The granted, denied or checking alert; none while nobody is signed in. */
  alert: SendAsAlert | null;
  /** "Sign in with Microsoft" while the card's form is sign-in (`sendAsCardForm`); null otherwise and while loading. */
  signIn: { label: string; icon: ReactNode } | null;
  /** Why replies by email are off, under the sign-in. */
  hint: string | null;
  loading: boolean;
  disabled: boolean;
  starting: boolean;
  signingOut: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

/** One alert of the card: its icon, its two lines and, on granted and denied, Sign Out. */
function SignInAlert({ alert, busy, onSignOut }: { alert: SendAsAlert; busy: boolean; onSignOut: () => void }) {
  const tone = TONE_LOOK[alert.tone];
  return (
    <Alert
      variant={tone.variant}
      role={tone.role}
      className={cn(
        'flex flex-col items-start gap-[var(--spacing-system-m)] p-[var(--spacing-system-m)] content-md:flex-row content-md:items-center',
        tone.className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-[var(--spacing-system-m)]">
        <span className="shrink-0 pt-[var(--spacing-system-xxs)]">
          <tone.Icon size={20} aria-hidden />
        </span>
        <div className="grid min-w-0 grid-cols-1 gap-[var(--spacing-system-xxs)]">
          <p className="break-words text-h6">{alert.title}</p>
          <p className="break-words text-h6">{alert.description}</p>
        </div>
      </div>
      {alert.signOut && (
        <Button variant="outline" onClick={onSignOut} disabled={busy} className="w-full shrink-0 content-md:w-auto">
          Sign Out
        </Button>
      )}
    </Alert>
  );
}

/**
 * The send-only sign-in card (Figma 4527-132452 not signed in, 4527-132509 granted, 4527-132567 denied; Edit Mailbox
 * 4679-130269): the line on what the sign-in is, then either the sign-in button or the alert with Sign Out, then why
 * replies by email are off. While the mailbox is read it is the same card, locked, with the button's text as a bar.
 */
export function SendAsSignInView({
  alert,
  signIn,
  hint,
  loading,
  disabled,
  starting,
  signingOut,
  onSignIn,
  onSignOut,
}: SendAsSignInViewProps) {
  const locked = loading || disabled || starting || signingOut;
  return (
    <div className="grid grid-cols-1 gap-[var(--spacing-system-m)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-m)]">
      <p className="text-ods-text-primary text-h4">{SEND_AS_INTRO}</p>
      {alert && <SignInAlert alert={alert} busy={locked} onSignOut={onSignOut} />}
      {(loading || signIn) && (
        <div>
          <Button
            variant="outline"
            leftIcon={signIn?.icon}
            onClick={onSignIn}
            disabled={locked}
            loading={starting}
            // While the mailbox is read the label is a bar: the button still says what it is.
            aria-label={signIn ? undefined : 'Sign in'}
            className="w-full content-md:w-auto"
          >
            {signIn ? signIn.label : <TextLineSkeleton as="span" type="h6" className="w-40" />}
          </Button>
        </div>
      )}
      {hint && <p className="text-ods-text-secondary text-h6">{hint}</p>}
    </div>
  );
}
