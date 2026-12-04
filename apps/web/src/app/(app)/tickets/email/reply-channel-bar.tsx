'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import {
  ChatOffIcon,
  ChatsIcon,
  EmailIcon,
  QuestionCircleIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Switch,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReplyChannel, ReplyChannels } from './reply-channels';
import type { ReplyComposerState } from './use-ticket-email-side';

/** A channel the composer does not offer: its name, and why on hover or focus. */
function UnavailableChannel({ label, reason }: { label: string; reason: string }) {
  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className="flex shrink-0 cursor-default items-center gap-[var(--spacing-system-xxs)] text-ods-text-secondary"
            aria-label={`${label}: ${reason}`}
          >
            {label}
            <QuestionCircleIcon size={16} aria-hidden />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" align="end" className="max-w-xs">
          {reason}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/** Where the reply goes, in the words of Figma tickets 9355-67458 to 9355-68705. */
function lineOf(channels: ReplyChannels, channel: ReplyChannel): string {
  if (channel === 'email' && channels.email.available) {
    return channels.fromEmail ? 'Reply is sent by email to the thread' : 'Reply is sent by email';
  }
  if (channels.chat.available) return "Reply goes to the user's device chat";
  return 'No reply can reach the requester from here yet';
}

/**
 * The line over a ticket's composer (Figma tickets 9355-67458 to 9355-68705): where a reply goes; Email and Chat with
 * the switch between them when both can reach the requester, else the channel that cannot, with its reason. Null
 * channels while the ticket's email side is read: the line holds its place, so the composer does not move when it lands.
 */
export function ReplyChannelBar({ reply }: { reply: ReplyComposerState }) {
  const { channels, channel, onChannelChange } = reply;
  const both = !!channels?.email.available && !!channels.chat.available;
  const emailLine = channels != null && channel === 'email' && channels.email.available;
  const Icon = emailLine ? EmailIcon : channels && !channels.chat.available ? ChatOffIcon : ChatsIcon;
  return (
    <div className="flex min-w-0 items-center gap-[var(--spacing-system-xsf)] border-b border-ods-border px-[var(--spacing-system-sf)] py-[var(--spacing-system-xsf)] text-h6">
      <Icon size={16} className="shrink-0 text-ods-text-secondary" aria-hidden />
      {channels ? (
        <>
          <span className="min-w-0 flex-1 truncate text-ods-text-secondary">{lineOf(channels, channel)}</span>
          {both && (
            <div
              role="group"
              aria-label="Reply channel"
              className="flex shrink-0 items-center gap-[var(--spacing-system-xsf)]"
            >
              <span className={channel === 'email' ? 'text-ods-text-primary' : 'text-ods-text-secondary'}>Email</span>
              <Switch
                checked={channel === 'chat'}
                onCheckedChange={toChat => onChannelChange(toChat ? 'chat' : 'email')}
                aria-label="Reply in chat instead of by email"
              />
              <span className={channel === 'chat' ? 'text-ods-text-primary' : 'text-ods-text-secondary'}>Chat</span>
            </div>
          )}
          {!channels.chat.available && <UnavailableChannel label="Chat unavailable" reason={channels.chat.reason} />}
          {!channels.email.available && <UnavailableChannel label="Email unavailable" reason={channels.email.reason} />}
        </>
      ) : (
        <TextLineSkeleton as="span" type="h6" className="w-56" />
      )}
    </div>
  );
}
