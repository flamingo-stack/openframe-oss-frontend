'use client';

import { ChatTypingIndicator } from '@flamingo-stack/openframe-frontend-core/components/chat';
import {
  CheckCircleIcon,
  Copy02Icon,
  ExternalLinkIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionRequirement,
  Button,
  Input,
  Tag,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCopyToClipboard } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useCallback } from 'react';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { LoadingParagraph } from '@/app/components/shared/loading-paragraph';
import { useSameWindowLinks } from '@/app/hooks/use-same-window-links';
import { accessStateHint, checkResultTag, isReadable, providerPresentation } from '../../utils/tenant-presentation';
import type { CheckVerdict } from './use-check-connection';

export type ConsentMode = 'new' | 'reconnect' | 'details';

export interface ConsentPanelProps {
  provider: string;
  /** `null` = no link outstanding (never minted, expired, or consumed by a successful consent). */
  consentUrl: string | null | undefined;
  mode: ConsentMode;
  /** A probe is in flight. */
  checking: boolean;
  /** What the last probe said, until the next click or a new link. */
  verdict: CheckVerdict | null;
  onCheck: () => void;
  /** New page only: unlock the domain field (the link becomes void). */
  onEditDomain?: () => void;
  disabled?: boolean;
  /**
   * What Check Connection and Edit Domain need (Cloud tenants Manage, RBAC: `checkDirectoryConnection` is a mutation):
   * unmet, both are drawn disabled with the reason. Copying and opening the link stay open.
   */
  requires?: ActionRequirement;
}

const LINK_PLACEHOLDER: Record<ConsentMode, string> = {
  new: 'No consent link is available yet.',
  reconnect: 'No consent link is available yet.',
  // A connected-then-revoked tenant has no link outstanding: the one it had
  // was consumed by the consent that was later withdrawn. Reconnect mints one.
  details: 'No consent link is outstanding — use Reconnect to issue a new one.',
};

/** The two lines the provider's consent instruction runs to at the card's usual width. */
const CONSENT_INSTRUCTION_SKELETON_LINES = 2;

const CONSENT_CARD_CLASSES =
  'flex flex-col gap-[var(--spacing-system-m)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-m)]';
/** The frames set the URL a step below body scale. */
const CONSENT_LINK_INPUT_CLASSES = '[&>input]:text-h6';
/** The action row under the link: the button, then whatever the probe has to say beside it. */
const CONSENT_ACTIONS_CLASSES = 'flex flex-wrap items-center gap-[var(--spacing-system-m)]';

/**
 * The consent hand-off card the Figma frames draw (2097-122222 / 2097-119207 /
 * 2108-81037): the instruction for the customer's admin, the link in a
 * read-only field with copy + open inside it, and "Check Connection" with the
 * probe's verdict beside it — the read that proves the grant. Core `Input`,
 * `Button` and `Tag` only; the card owns nothing but which copy and which
 * state goes where.
 *
 * In a loading scope (before the record is known) it draws the same frame, field and buttons, locked; only the
 * instruction is a text bar (it names the provider, which the record has not said yet), of the two lines it runs to
 * at the card's usual width. Nothing but `mode` is read then.
 */
export function ConsentLinkPanel({
  provider,
  consentUrl,
  mode,
  checking,
  verdict,
  onCheck,
  onEditDomain,
  disabled = false,
  requires,
}: ConsentPanelProps) {
  const loading = useLoadingScope();
  const locked = loading || disabled || isUnmet(requires);
  const { consentInstruction, reapproveInstruction, openLabel } = providerPresentation(provider);
  const sameWindow = useSameWindowLinks();
  const { copy } = useCopyToClipboard({ successDescription: 'Consent link copied to clipboard' });

  const url = consentUrl ?? null;
  // Copy and open need a link; the probe does not — `checkDirectoryConnection`
  // always runs, and for a revoked tenant it is how the MSP learns whether the
  // admin has consented again.
  const inert = loading || disabled || !url;

  const openLink = useCallback(() => {
    if (!url) return;
    // `target="_blank"` is dead in the app shells' web views; the same window is
    // the only way there, and the hook already says which case this is.
    if (sameWindow) {
      window.location.assign(url);
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }, [sameWindow, url]);

  const answered = verdict?.kind === 'answered' && !checking ? verdict.access : null;
  const resultTag = answered ? checkResultTag(answered) : null;
  const connected = answered ? isReadable(answered.state) : false;

  return (
    <section className="flex flex-col gap-[var(--spacing-system-xxs)]" aria-label="Grant admin consent">
      {mode !== 'details' && (
        <div className="flex items-center justify-between gap-[var(--spacing-system-xs)]">
          <p className="text-ods-text-secondary text-h5">Grant admin consent</p>
          {/* The connect step offers Edit Domain until the admin has consented (locked while loading). */}
          {(onEditDomain || (loading && mode === 'new')) && (
            <RequirementTooltip requires={requires}>
              <Button
                variant="link"
                size="compact"
                className="underline underline-offset-2"
                onClick={onEditDomain}
                disabled={locked}
              >
                Edit Domain
              </Button>
            </RequirementTooltip>
          )}
        </div>
      )}
      <div className={CONSENT_CARD_CLASSES}>
        <LoadingParagraph
          loading={loading}
          text={mode === 'reconnect' ? reapproveInstruction : consentInstruction}
          tone="primary"
          lines={CONSENT_INSTRUCTION_SKELETON_LINES}
        />
        <Input
          readOnly
          disabled={loading}
          value={url ?? ''}
          placeholder={LINK_PLACEHOLDER[mode]}
          aria-label="Consent link"
          // Select-on-focus makes the keyboard copy path (Tab, ⌘C) as short as the button.
          className={CONSENT_LINK_INPUT_CLASSES}
          onFocus={event => event.currentTarget.select()}
          endAdornment={
            <span className="flex items-center gap-[var(--spacing-system-xxs)]">
              <Button
                variant="transparent"
                size="icon-sm"
                aria-label="Copy consent link"
                onClick={() => url && copy(url)}
                disabled={inert}
              >
                <Copy02Icon className="text-ods-text-secondary" />
              </Button>
              <Button variant="transparent" size="icon-sm" aria-label={openLabel} onClick={openLink} disabled={inert}>
                <ExternalLinkIcon className="text-ods-text-secondary" />
              </Button>
            </span>
          }
        />
        <div className={CONSENT_ACTIONS_CLASSES}>
          {/*
            The frames (2097-122247 → 122274) keep every control as it is while
            the probe runs and change only the slot beside the button: the three
            dots, then the verdict. The hook ignores a second click mid-probe, so
            the button stays live-looking without starting a second one.
          */}
          <RequirementTooltip requires={requires}>
            <Button variant="outline" onClick={onCheck} disabled={locked} aria-busy={checking || undefined}>
              Check Connection
            </Button>
          </RequirementTooltip>
          {checking && (
            <span role="status" aria-label="Checking the connection" className="flex items-center">
              <ChatTypingIndicator size="sm" dotClassName="bg-ods-text-secondary" aria-hidden="true" />
            </span>
          )}
          {resultTag && (
            <Tag
              label={resultTag.label}
              variant={resultTag.variant}
              icon={connected ? <CheckCircleIcon className="h-4 w-4" /> : undefined}
            />
          )}
        </div>
        {answered && !connected && (
          <p className="text-ods-text-secondary text-h6" role="status">
            {accessStateHint(answered.state)}
          </p>
        )}
        {verdict?.kind === 'failed' && !checking && (
          <p className="text-ods-error text-h6" role="status">
            {verdict.message}
          </p>
        )}
      </div>
    </section>
  );
}
