'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { ExpandChevron } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { BrainIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { type ActionRequirement, Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useId, useState } from 'react';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { formatDate } from '@/lib/format-date';
import { formatCount } from '@/lib/format-number';
import { type MemoryScopeKind, rawMemoryEntryId } from '../api/memory-api';
import {
  type ChatMemoryRule,
  memoryChatQueryKeys,
  type SessionMemoryEntry,
  setChatRuleExcluded,
} from '../api/memory-chat-api';
import { actorName, scopeLabel, scopeSubject } from '../utils/memory-presentation';
import { chatMemorySummary, excludedSessionNoteIds } from './chat-memory-summary';
import { KeepSessionMemoryAction } from './keep-session-memory-action';
import { KeepSessionMemoryDialog } from './keep-session-memory-dialog';
import { useChatMemoryContext, useMemoryReachesEveryChat } from './use-chat-memory-context';

/** The layers a chat's rules come from, widest first: the order a reader checks where a rule reaches. */
const LAYER_ORDER: readonly MemoryScopeKind[] = ['TENANT', 'CUSTOMER', 'PERSONAL', 'SESSION'];

/** The chat's rules by layer, in {@link LAYER_ORDER}; a layer with no rule is left out. */
function byLayer(rules: readonly ChatMemoryRule[]): { kind: MemoryScopeKind; rules: ChatMemoryRule[] }[] {
  return LAYER_ORDER.flatMap(kind => {
    const layer = rules.filter(rule => rule.entry.scope.kind === kind);
    return layer.length > 0 ? [{ kind, rules: layer }] : [];
  });
}

/** "Northwind +1 · Anna Smith · Dec 3, 2026 · ~40 tokens": where a rule reaches, who wrote it last and its cost. */
function ruleCaption(rule: ChatMemoryRule, excluded: boolean): string {
  const { entry } = rule;
  return [
    excluded ? 'Off in this chat' : null,
    entry.scope.kind === 'CUSTOMER' ? scopeSubject(entry.scope) : null,
    actorName(entry.author),
    formatDate(entry.updatedAt),
    `~${formatCount(rule.tokenEstimate)} tokens`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * One of the chat's rules, with Turn On / Turn Off and, on the chat's own rule, Keep. Both write (Turn Off is the
 * backend's `setMingoChatRuleExcluded`): `manageRequires` is Manage on Mingo (RBAC), and unmet, both are drawn disabled
 * with the reason.
 */
function RuleRow({
  rule,
  excluded,
  disabled,
  onToggle,
  session,
  onKeep,
  manageRequires,
}: {
  rule: ChatMemoryRule;
  excluded: boolean;
  disabled: boolean;
  onToggle: () => void;
  /** The rule is this chat's own (a session entry): it can be kept beyond the chat. */
  session?: SessionMemoryEntry;
  onKeep: () => void;
  manageRequires: ActionRequirement;
}) {
  return (
    <li className="flex items-start justify-between gap-[var(--spacing-system-xs)]">
      <div className="min-w-0 break-words text-h6">
        <p className={excluded ? 'text-ods-text-secondary' : undefined}>{rule.entry.text}</p>
        <p className="text-ods-text-secondary">{ruleCaption(rule, excluded)}</p>
      </div>
      <div className="flex shrink-0 gap-[var(--spacing-system-xxs)]">
        {session && <KeepSessionMemoryAction entry={session} onKeep={onKeep} requires={manageRequires} />}
        <RequirementTooltip requires={manageRequires}>
          <Button
            type="button"
            variant="outline"
            size="compact"
            disabled={disabled || isUnmet(manageRequires)}
            onClick={onToggle}
          >
            {excluded ? 'Turn On' : 'Turn Off'}
          </Button>
        </RequirementTooltip>
      </div>
    </li>
  );
}

/** A session entry that is not one of the chat's rules (a note kept for this chat only). */
function SessionEntryRow({
  entry,
  excluded,
  onKeep,
  keepRequires,
}: {
  entry: SessionMemoryEntry;
  excluded: boolean;
  onKeep: () => void;
  keepRequires: ActionRequirement;
}) {
  return (
    <li className="flex items-start justify-between gap-[var(--spacing-system-xs)]">
      <div className="min-w-0 break-words text-h6">
        <p>{entry.text}</p>
        <p className="text-ods-text-secondary">
          This chat only · {entry.kind === 'NOTE' ? 'Note' : 'Rule'} · {formatDate(entry.createdAt)}
          {excluded ? ' · Left out of this chat' : ''}
        </p>
      </div>
      <div className="shrink-0">
        <KeepSessionMemoryAction entry={entry} onKeep={onKeep} requires={keepRequires} />
      </div>
    </li>
  );
}

export function ChatMemoryStrip({ dialogId }: { dialogId: string }) {
  const [keeping, setKeeping] = useState<SessionMemoryEntry | null>(null);
  return (
    <>
      <ChatMemorySection dialogId={dialogId} onKeep={setKeeping} />
      {/* Outside the section: a failed background read must not close the dialog and lose what was picked. */}
      {keeping && <KeepSessionMemoryDialog dialogId={dialogId} entry={keeping} onClose={() => setKeeping(null)} />}
    </>
  );
}

/** The strip's place over the composer: what opens in it pushes the thread up smoothly. The clip leaves a focus ring. */
function EasedLine({ open, children }: { open: boolean; children?: ReactNode }) {
  return (
    <div
      className={cn(
        'grid transition-[grid-template-rows] duration-200 motion-reduce:transition-none',
        open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
      )}
    >
      <div className="min-h-0 min-w-0 overflow-clip [overflow-clip-margin:4px]">{open && children}</div>
    </div>
  );
}

function ChatMemorySection({ dialogId, onKeep }: { dialogId: string; onKeep: (entry: SessionMemoryEntry) => void }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const manageMingo = usePermissionRequirement('MINGO_MANAGE');
  const queryKey = memoryChatQueryKeys.context(dialogId);
  const contextQuery = useChatMemoryContext(dialogId);
  const context = contextQuery.isError ? null : contextQuery.data;
  const expected = useMemoryReachesEveryChat();
  const exclusion = useMutation({
    mutationFn: ({ entryId, excluded }: { entryId: string; excluded: boolean }) =>
      setChatRuleExcluded({ dialogId, entryId, excluded }),
    onMutate: () => queryClient.cancelQueries({ queryKey }),
    onSuccess: updated => {
      if (updated) {
        queryClient.setQueryData(queryKey, updated);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
    onError: (error: Error) =>
      toast({ title: "Couldn't update chat memory", description: error.message, variant: 'destructive' }),
  });

  if (!context) {
    // Most chats have no memory, and a bar held for one that then closed dropped the thread above the composer. The line
    // is held only when a rule already known reaches this chat too.
    return (
      <EasedLine open={contextQuery.isPending && expected}>
        <div aria-hidden className="flex h-6 items-center">
          <TextLineSkeleton type="h6" className="w-56 max-w-full" />
        </div>
      </EasedLine>
    );
  }
  const { activeRules, excludedRules, sessionEntries, totalEstimatedTokens, maxTokens } = context;
  const hasMemory = activeRules.length + excludedRules.length + sessionEntries.length > 0;
  if (!hasMemory) return <EasedLine open={false} />;
  const rules = [...activeRules, ...excludedRules];
  // A rule kept for this chat only is also a session entry (one id): one row, with Keep beside Exclude.
  const sessionById = new Map(sessionEntries.map(entry => [entry.id, entry]));
  const ruleIds = new Set(rules.map(rule => rule.entry.id));
  const otherSessionEntries = sessionEntries.filter(entry => !ruleIds.has(entry.id));
  const excludedNoteIds = excludedSessionNoteIds(context);
  const layers = byLayer(rules);
  if (otherSessionEntries.length > 0 && !layers.some(layer => layer.kind === 'SESSION')) {
    layers.push({ kind: 'SESSION', rules: [] });
  }

  return (
    <EasedLine open>
      <section aria-label="Memory in this chat" className="grid gap-[var(--spacing-system-xs)]">
        <Button
          type="button"
          variant="link"
          noPaddingX
          size="compact"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded(value => !value)}
          className="h-auto min-h-6 w-fit max-w-full"
        >
          <BrainIcon className="h-4 w-4 shrink-0" />
          <span className="min-w-0 whitespace-normal text-left">
            Memory in this chat · {chatMemorySummary(context, excludedNoteIds)}
          </span>
          <ExpandChevron expanded={expanded} />
        </Button>
        <div id={id} hidden={!expanded}>
          {expanded && (
            <div className="grid max-h-52 gap-[var(--spacing-system-xs)] overflow-y-auto">
              <p className="text-ods-text-secondary text-h6">
                About {formatCount(totalEstimatedTokens)} of {formatCount(maxTokens)} rule tokens
              </p>
              {layers.map(layer => (
                <div key={layer.kind} className="grid gap-[var(--spacing-system-xxs)]">
                  <p className="text-ods-text-secondary text-h5">{scopeLabel(layer.kind)}</p>
                  <ul aria-label={`${scopeLabel(layer.kind)} rules`} className="grid gap-[var(--spacing-system-xs)]">
                    {layer.rules.map(rule => {
                      const excluded = excludedRules.includes(rule);
                      const session = sessionById.get(rule.entry.id);
                      return (
                        <RuleRow
                          key={rule.entry.id}
                          rule={rule}
                          excluded={excluded}
                          disabled={exclusion.isPending}
                          onToggle={() => exclusion.mutate({ entryId: rule.entry.id, excluded: !excluded })}
                          session={session}
                          onKeep={() => session && onKeep(session)}
                          manageRequires={manageMingo}
                        />
                      );
                    })}
                    {layer.kind === 'SESSION' &&
                      otherSessionEntries.map(entry => (
                        <SessionEntryRow
                          key={entry.id}
                          entry={entry}
                          excluded={excludedNoteIds.has(rawMemoryEntryId(entry.id))}
                          onKeep={() => onKeep(entry)}
                          keepRequires={manageMingo}
                        />
                      ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </EasedLine>
  );
}
