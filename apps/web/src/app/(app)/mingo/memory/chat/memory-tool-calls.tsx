'use client';

import type { ChatHostExtensions, ChatToolCallView } from '@flamingo-stack/openframe-frontend-core/components/chat';
import type { ReactNode } from 'react';
import { useProfileCustomers } from '@/app/(app)/monitoring/profiles/use-profile-customers';
import { formatDate } from '@/lib/format-date';
import { formatCount } from '@/lib/format-number';
import { rawIdOfType } from '@/lib/relay-id';
import type { MemoryKind, MemoryScopeKind } from '../api/memory-api';
import {
  FORGET_MEMORY_TOOL,
  READ_MEMORY_FACTS_TOOL,
  REMEMBER_MEMORY_TOOL,
  SEARCH_MEMORY_TOOLS,
} from '../api/memory-chat-api';
import { isMemoryScopeKind, scopeLabel } from '../utils/memory-presentation';

/**
 * How the chat shows Mingo Memory's tool calls: in words, never as their raw arguments and JSON results (ids, hashes,
 * machine fields). Drawn by the lib's approval card rows and tool run rows (`ChatHostExtensions.toolCall`).
 */

const MEMORY_TOOLS: readonly string[] = [
  REMEMBER_MEMORY_TOOL,
  FORGET_MEMORY_TOOL,
  READ_MEMORY_FACTS_TOOL,
  ...SEARCH_MEMORY_TOOLS,
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** A tool's result as an object: most are JSON, a few are sentences. */
function resultObject(result: string | undefined): Record<string, unknown> | null {
  if (!result) return null;
  try {
    const parsed: unknown = JSON.parse(result);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function readMemoryTopic(result: string | undefined): Record<string, unknown> | null {
  const response = resultObject(result);
  return Array.isArray(response?.matches) ? (response.matches.find(isRecord) ?? null) : response;
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${formatCount(n)} ${n === 1 ? one : many}`;
}

function kindWord(kind: MemoryKind): string {
  return kind === 'NOTE' ? 'note' : 'rule';
}

/** The customers a call names, as raw organization ids: `customerIds`, else the one `customerId`. */
function customerIdsOf(args: Record<string, unknown> | null | undefined): string[] {
  const many = Array.isArray(args?.customerIds) ? args.customerIds.flatMap(id => text(id) ?? []) : [];
  const one = text(args?.customerId);
  const ids = many.length > 0 ? many : one ? [one] : [];
  return [...new Set(ids.map(id => rawIdOfType('Organization', id)))];
}

/** What a remember call proposes: the wording, rule or note, who recalls it and the customers it names. */
export interface RememberProposal {
  text: string;
  kind: MemoryKind;
  scope: MemoryScopeKind;
  /** Raw organization ids. */
  customerIds: string[];
}

export function rememberProposalOf(args: Record<string, unknown> | null | undefined): RememberProposal {
  const kind = args?.approvedKind ?? args?.proposedKind;
  return {
    text: typeof args?.text === 'string' ? args.text : '',
    kind: kind === 'NOTE' ? 'NOTE' : 'RULE',
    scope: isMemoryScopeKind(args?.visibility) ? args.visibility : 'PERSONAL',
    customerIds: customerIdsOf(args),
  };
}

/** "Northwind Logistics, Bayfront Dental": the customers by name, looked up once each. */
function CustomerNames({ ids, fallback }: { ids: readonly string[]; fallback: string }) {
  const { options } = useProfileCustomers(ids);
  const names = ids.map(id => options.find(option => option.value === id)?.label).filter(Boolean);
  return <>{names.length > 0 ? names.join(', ') : fallback}</>;
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-[var(--spacing-system-xxs)] py-[var(--spacing-system-xxs)]">
      <span className="text-ods-text-secondary">{label}</span>
      <span className="whitespace-pre-wrap break-words text-ods-text-primary">{children}</span>
    </div>
  );
}

function Audience({ scope, customerIds }: { scope: MemoryScopeKind; customerIds: readonly string[] }) {
  if (scope !== 'CUSTOMER' || customerIds.length === 0) return <>{scopeLabel(scope)}</>;
  return <CustomerNames ids={customerIds} fallback={plural(customerIds.length, 'customer')} />;
}

function rememberPresentation(call: ChatToolCallView) {
  const proposal = rememberProposalOf(call.arguments);
  const saved = call.success === true ? resultObject(call.result) : null;
  if (!saved) return { proposal, saved: null };
  const savedText = text(saved.text);
  const savedKind = saved.kind === 'NOTE' || saved.kind === 'RULE' ? saved.kind : proposal.kind;
  const savedCustomers = customerIdsOf(saved);
  return {
    proposal,
    saved: {
      entry: {
        text: savedText ?? proposal.text,
        kind: savedKind,
        scope: isMemoryScopeKind(saved.visibility) ? saved.visibility : proposal.scope,
        customerIds: savedCustomers.length > 0 ? savedCustomers : proposal.customerIds,
      },
      hasSavedText: !!savedText,
      editedByApprover: saved.editedByApprover === true,
    },
  };
}

/** A remember call: what it keeps, and once it ran, what was kept (the approver may have changed it). */
function RememberDetails({ call }: { call: ChatToolCallView }) {
  const { proposal, saved } = rememberPresentation(call);
  const entry = saved?.entry ?? proposal;
  return (
    <>
      <DetailRow label={saved ? 'Kept' : 'Proposed'}>{entry.text}</DetailRow>
      <DetailRow label="Kind">{entry.kind === 'NOTE' ? 'Note' : 'Rule'}</DetailRow>
      <DetailRow label="Who recalls it">
        <Audience scope={entry.scope} customerIds={entry.customerIds} />
      </DetailRow>
      {saved?.editedByApprover && <DetailRow label="Changed">Edited before it was approved</DetailRow>}
      {call.success === false && call.result && <DetailRow label="Not kept">{call.result}</DetailRow>}
    </>
  );
}

/** How many saved facts a forget call proposed. */
function forgetProposedCount(args: Record<string, unknown> | undefined): number {
  if (Array.isArray(args?.entries)) return args.entries.length;
  return text(args?.factId) ? 1 : 0;
}

/** How many facts a forget call forgot: the approver may have unticked some. Undefined until it ran. */
function forgottenCountOf(call: ChatToolCallView): number | undefined {
  const forgotten = call.success === true ? resultObject(call.result)?.forgottenCount : undefined;
  return typeof forgotten === 'number' ? forgotten : undefined;
}

function ForgetDetails({ call }: { call: ChatToolCallView }) {
  const proposed = forgetProposedCount(call.arguments);
  const forgotten = forgottenCountOf(call);
  const outcome = resultObject(call.result);
  const outcomeText = outcome ? text(outcome.text) : call.result;
  return (
    <>
      <DetailRow label="Proposed">{plural(proposed, 'saved fact')}</DetailRow>
      {call.success === true && (
        <DetailRow label="Forgotten">
          {forgotten !== undefined ? plural(forgotten, 'fact') : (outcomeText ?? 'Done')}
        </DetailRow>
      )}
      {call.success === false && call.result && <DetailRow label="Not forgotten">{call.result}</DetailRow>}
    </>
  );
}

interface FoundFact {
  id: string;
  text: string;
  kind: MemoryKind;
  customerIds: string[];
  updatedAt?: string;
  expiresAt?: string;
}

function foundFactsOf(result: Record<string, unknown> | null): FoundFact[] {
  const facts = Array.isArray(result?.facts) ? result.facts : [];
  return facts.flatMap(fact => {
    if (!isRecord(fact)) return [];
    const factText = text(fact.text);
    if (!factText) return [];
    return [
      {
        id: text(fact.revisionId) ?? text(fact.factId) ?? factText,
        text: factText,
        kind: fact.kind === 'RULE' ? 'RULE' : 'NOTE',
        customerIds: customerIdsOf(fact),
        updatedAt: text(fact.updatedAt) ?? text(fact.sourceEffectiveAt),
        expiresAt: text(fact.expiresAt),
      } satisfies FoundFact,
    ];
  });
}

/** "2 notes, 1 rule" of a recall: the backend's own summary, else counted from the facts. */
function recallCounts(result: Record<string, unknown> | null): string | undefined {
  const summary = isRecord(result?.recallSummary) ? result.recallSummary : null;
  const facts = foundFactsOf(result);
  if (!summary && facts.length === 0) return undefined;
  const notes = summary ? count(summary.noteCount) : facts.filter(fact => fact.kind === 'NOTE').length;
  const rules = summary ? count(summary.ruleCount) : facts.filter(fact => fact.kind === 'RULE').length;
  return `${plural(notes, 'note')}, ${plural(rules, 'rule')}`;
}

function FoundFactRow({ fact }: { fact: FoundFact }) {
  const meta = [
    fact.kind === 'RULE' ? 'Rule' : 'Note',
    fact.updatedAt ? `updated ${formatDate(fact.updatedAt)}` : null,
    fact.expiresAt ? `kept until ${formatDate(fact.expiresAt)}` : null,
  ].filter(Boolean);
  return (
    <li className="flex flex-col gap-[var(--spacing-system-xxs)] py-[var(--spacing-system-xxs)]">
      <span className="whitespace-pre-wrap break-words text-ods-text-primary">{fact.text}</span>
      <span className="text-ods-text-secondary">
        {meta.join(' · ')}
        {fact.customerIds.length > 0 && (
          <>
            {' · '}
            <CustomerNames ids={fact.customerIds} fallback={plural(fact.customerIds.length, 'customer')} />
          </>
        )}
      </span>
    </li>
  );
}

/** The facts Mingo read from memory: the "Found in memory" card. */
function FoundInMemoryDetails({ call }: { call: ChatToolCallView }) {
  if (call.success === false) return call.result ? <DetailRow label="Not read">{call.result}</DetailRow> : null;
  const result = readMemoryTopic(call.result);
  const facts = foundFactsOf(result);
  if (facts.length === 0) return <DetailRow label="Found in memory">Nothing on this topic</DetailRow>;
  return (
    <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
      <span className="text-ods-text-secondary">Found in memory</span>
      <ul className="flex flex-col">
        {facts.map(fact => (
          <FoundFactRow key={fact.id} fact={fact} />
        ))}
      </ul>
      {result?.hasMoreFacts === true && <span className="text-ods-text-secondary">Mingo can read more on request</span>}
    </div>
  );
}

function searchTerm(args: Record<string, unknown> | undefined): string | undefined {
  return text(args?.requiredName) ?? text(args?.query);
}

function topicTitlesOf(result: Record<string, unknown> | null): string[] {
  const matches = Array.isArray(result?.matches) ? result.matches : [];
  return matches.flatMap(match => (isRecord(match) ? (text(match.title) ?? []) : []));
}

function SearchDetails({ call }: { call: ChatToolCallView }) {
  const term = searchTerm(call.arguments);
  const titles = topicTitlesOf(resultObject(call.result));
  return (
    <>
      {term && <DetailRow label="Looked for">{term}</DetailRow>}
      {call.success === false && call.result && <DetailRow label="Not searched">{call.result}</DetailRow>}
      {call.success === true && (
        <DetailRow label="Topics found">{titles.length > 0 ? titles.join('\n') : 'No matching topics'}</DetailRow>
      )}
    </>
  );
}

function summaryOf(call: ChatToolCallView): string | undefined {
  switch (call.toolName) {
    case REMEMBER_MEMORY_TOOL: {
      const { proposal, saved } = rememberPresentation(call);
      const kept = saved?.hasSavedText === true;
      const entry = kept ? saved.entry : proposal;
      if (!entry.text) return undefined;
      return `${kept ? 'Kept' : 'Keep'} a ${kindWord(entry.kind)}: ${entry.text}`;
    }
    case FORGET_MEMORY_TOOL: {
      const proposed = forgetProposedCount(call.arguments);
      if (proposed === 0) return undefined;
      const forgotten = forgottenCountOf(call);
      if (forgotten === undefined) return `Forget ${plural(proposed, 'saved fact')}`;
      return forgotten < proposed
        ? `Forgot ${formatCount(forgotten)} of ${plural(proposed, 'saved fact')}`
        : `Forgot ${plural(forgotten, 'saved fact')}`;
    }
    case READ_MEMORY_FACTS_TOOL: {
      const result = readMemoryTopic(call.result);
      const title = text(result?.title);
      const counts = recallCounts(result);
      if (!title && !counts) return undefined;
      return ['Found in memory', title, counts].filter(Boolean).join(' · ');
    }
    default: {
      const term = searchTerm(call.arguments);
      const titles = topicTitlesOf(resultObject(call.result));
      const found = call.success === true ? plural(titles.length, 'topic') : undefined;
      if (!term) return found ? `Searched memory · ${found}` : undefined;
      return [`Searched memory for “${term}”`, found].filter(Boolean).join(' · ');
    }
  }
}

function detailsOf(call: ChatToolCallView): ReactNode {
  switch (call.toolName) {
    case REMEMBER_MEMORY_TOOL:
      return <RememberDetails call={call} />;
    case FORGET_MEMORY_TOOL:
      return <ForgetDetails call={call} />;
    case READ_MEMORY_FACTS_TOOL:
      return <FoundInMemoryDetails call={call} />;
    default:
      return <SearchDetails call={call} />;
  }
}

export const MEMORY_TOOL_CALL: NonNullable<ChatHostExtensions['toolCall']> = {
  handles: toolName => MEMORY_TOOLS.includes(toolName),
  summary: summaryOf,
  details: detailsOf,
};
