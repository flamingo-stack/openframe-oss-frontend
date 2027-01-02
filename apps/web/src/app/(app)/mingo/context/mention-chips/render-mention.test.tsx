/**
 * `record://chat/<dialogId>` reaches the chat-reference chip, and an inline chip draws no icon; a saved rule opens Memory.
 */

import { InlineChip, RecordChip } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { isValidElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { routes } from '@/lib/routes';
import { AuditEventRecordChip } from './audit-event-record-chip';
import { ChatReferenceChip } from './chat-reference-chip';
import { GraphqlMentionChip } from './relay-mention-chips';
import { renderMingoRecordChip } from './render-mention';

// The entity chips reach Relay (`graphql` tags need the compiler transform) and
// the picker's data components; none of them run for a chat reference.
vi.mock('react-relay', () => ({ graphql: () => ({}), useLazyLoadQuery: vi.fn() }));
vi.mock('./relay-mention-chips', () => ({ GraphqlMentionChip: vi.fn() }));
vi.mock('./rest-mention-chips', () => ({ RestMentionChip: vi.fn() }));
vi.mock('../context-sources', () => ({ MINGO_VIEW_ENTITY_TYPES: [] }));

const auditGate = vi.hoisted(() => ({ value: 'on' as FeatureFlagGate }));
vi.mock('@/app/hooks/use-audit-log-gate', () => ({ useAuditLogGate: () => auditGate.value }));

describe('renderMingoRecordChip', () => {
  it('renders a chat record as the chat-reference chip, with no icon', () => {
    const element = renderMingoRecordChip({ type: 'chat', id: 'd-1' });

    expect(isValidElement(element)).toBe(true);
    if (!isValidElement<{ id: string; icon?: unknown }>(element)) return;
    expect(element.type).toBe(ChatReferenceChip);
    expect(element.props.id).toBe('d-1');
    expect(element.props.icon).toBeUndefined();
  });

  it("leaves an unknown type to the lib's own chip", () => {
    expect(renderMingoRecordChip({ type: 'nothing', id: 'x' })).toBeNull();
  });

  const propsOf = (element: unknown) =>
    isValidElement<{ label?: string; fallbackLabel?: string; href?: string | null }>(element) ? element : null;

  it('draws a vulnerability as its CVE id, linked to its page, with no fetch', () => {
    const chip = propsOf(renderMingoRecordChip({ type: 'vulnerability', id: 'CVE-2024-1234' }));
    expect(chip?.type).toBe(RecordChip);
    expect(chip?.props.label).toBe('CVE-2024-1234');
    expect(chip?.props.href).toContain('CVE-2024-1234');
  });

  it('links a saved rule an answer cites to the rules of Mingo › Memory', () => {
    const chip = propsOf(renderMingoRecordChip({ type: 'memoryRule', id: 'rev-1', label: 'Saved Rule' }));
    expect(chip?.type).toBe(RecordChip);
    expect(chip?.props.label).toBe('Saved Rule');
    expect(chip?.props.href).toBe('/mingo/memory?tab=rules');
  });

  it('draws a session note citation without navigation or an ID fallback', () => {
    const chip = propsOf(renderMingoRecordChip({ type: 'sessionNote', id: 'rev-1' }));
    expect(chip?.type).toBe(InlineChip);
    expect(chip?.props).toEqual({ label: 'Session Note' });
  });

  it("hands a record's known name to its chip as the fallback", () => {
    const chip = propsOf(renderMingoRecordChip({ type: 'device', id: 'm1', label: 'MacBook' }));
    expect(chip?.type).toBe(GraphqlMentionChip);
    expect(chip?.props.fallbackLabel).toBe('MacBook');
  });

  it('reads every script id through Relay, whatever its shape', () => {
    for (const id of ['507f1f77bcf86cd799439011', '42']) {
      expect(propsOf(renderMingoRecordChip({ type: 'script', id }))?.type).toBe(GraphqlMentionChip);
    }
  });

  it('draws an audit event as its own chip, by the name the answer gives it', () => {
    const chip = renderMingoRecordChip({ type: 'auditEvent', id: 'evt-1', label: 'Script run' });
    expect(isValidElement(chip)).toBe(true);
    if (!isValidElement<{ id: string; label?: string }>(chip)) return;
    expect(chip.type).toBe(AuditEventRecordChip);
    expect(chip.props).toEqual({ id: 'evt-1', label: 'Script run' });
  });
});

describe('AuditEventRecordChip', () => {
  /** The lib chip it draws, with the props it hands it (its only hook is the gate, mocked here). */
  const drawn = (label?: string) => {
    const element = AuditEventRecordChip({ id: 'evt-1', label });
    return isValidElement<{ label?: string; href?: string | null; loading?: boolean }>(element) ? element : null;
  };

  it('links the event\'s page while the audit log is on, named "Audit event" when the answer gave no name', () => {
    auditGate.value = 'on';
    expect(drawn('Script run')?.type).toBe(RecordChip);
    expect(drawn('Script run')?.props).toMatchObject({
      label: 'Script run',
      href: routes.logs.auditEvent('evt-1'),
      loading: false,
    });
    expect(drawn()?.props.label).toBe('Audit event');
  });

  it('waits for the gate, and has no page while the audit log is off', () => {
    auditGate.value = 'loading';
    expect(drawn('Script run')?.props.loading).toBe(true);
    auditGate.value = 'off';
    expect(drawn('Script run')?.props).toMatchObject({ href: null, loading: false });
  });
});
