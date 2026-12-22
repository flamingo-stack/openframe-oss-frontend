import { describe, expect, it } from 'vitest';
import { AuditOutcome } from '@/generated/schema-enums';
import {
  AUDIT_LOG_QUICK_ACTIONS,
  type AuditEventMingoFacts,
  auditEventQuickActions,
  auditQuickActionPage,
} from './audit-mingo';

const event = (overrides: Partial<AuditEventMingoFacts> = {}): AuditEventMingoFacts => ({
  eventId: 'evt-1',
  actionLabel: 'Script run',
  outcome: AuditOutcome.SUCCESS,
  hasFailures: false,
  ...overrides,
});

const labels = (actions: { label: string }[]) => actions.map(a => a.label);

describe('auditQuickActionPage', () => {
  it('knows the Audit log tab and the event page, and nothing else', () => {
    expect(auditQuickActionPage('/logs-page', 'audit')).toBe('log');
    expect(auditQuickActionPage('/logs-page/', 'audit')).toBe('log');
    expect(auditQuickActionPage('/logs-page/audit-event', null)).toBe('event');
    expect(auditQuickActionPage('/logs-page/audit-event/', 'audit')).toBe('event');
    expect(auditQuickActionPage('/logs-page', 'logs')).toBeUndefined();
    expect(auditQuickActionPage('/logs-page', null)).toBeUndefined();
    expect(auditQuickActionPage('/devices', 'audit')).toBeUndefined();
  });
});

describe('the Audit log tab prompts', () => {
  it('asks who changed it, what failed today and what Mingo did, each sent whole', () => {
    expect(labels([...AUDIT_LOG_QUICK_ACTIONS])).toEqual([
      'Who changed this?',
      'What failed today?',
      'What did Mingo do?',
    ]);
    for (const action of AUDIT_LOG_QUICK_ACTIONS) {
      expect(action.prompt?.startsWith(action.label)).toBe(true);
      expect(action.prompt).toMatch(/audit (log|events)/);
    }
  });
});

describe('auditEventQuickActions', () => {
  it('offers Explain alone while the event is read, naming it "this event" in its record link', () => {
    const actions = auditEventQuickActions('evt-1', null);
    expect(labels(actions)).toEqual(['Explain this event']);
    expect(actions[0].prompt).toBe(
      'Explain this audit event: [this event](record://audit_event/evt-1). Who did it, to what, when, and how did it end?',
    );
  });

  it('offers Explain alone for an event that succeeded and started nothing that failed', () => {
    expect(labels(auditEventQuickActions('evt-1', event()))).toEqual(['Explain this event']);
  });

  it('asks why a failed or refused event failed, naming it by its action', () => {
    for (const outcome of [AuditOutcome.FAILURE, AuditOutcome.REFUSED]) {
      const actions = auditEventQuickActions('evt-1', event({ outcome }));
      expect(labels(actions)).toEqual(['Explain this event', 'Why did it fail?']);
      expect(actions[1].prompt).toBe(
        'Why did [Script run](record://audit_event/evt-1) fail? Name each failed or refused step and its reason.',
      );
    }
  });

  it('takes an outcome this build does not know as no failure: Explain alone, unless something it started failed', () => {
    expect(labels(auditEventQuickActions('evt-1', event({ outcome: null })))).toEqual(['Explain this event']);
    expect(labels(auditEventQuickActions('evt-1', event({ outcome: null, hasFailures: true })))).toEqual([
      'Explain this event',
      'Why did it fail?',
      'Retry on failed devices',
    ]);
  });

  it('offers a retry where something the event started failed, even when the event itself succeeded', () => {
    const actions = auditEventQuickActions('evt-1', event({ hasFailures: true }));
    expect(labels(actions)).toEqual(['Explain this event', 'Why did it fail?', 'Retry on failed devices']);
    expect(actions[2].prompt).toBe('Retry [Script run](record://audit_event/evt-1) on the devices where it failed.');
  });

  it('keeps the link whole for an id or a label that would break it', () => {
    const [explain] = auditEventQuickActions('a b(1)', event({ eventId: 'a b(1)', actionLabel: ' [Policy] saved ' }));
    expect(explain.prompt).toContain('[\\[Policy\\] saved](record://audit_event/a%20b%281%29)');
    const [unnamed] = auditEventQuickActions('evt-1', event({ actionLabel: '  ' }));
    expect(unnamed.prompt).toContain('[this event](record://audit_event/evt-1)');
  });

  it('gives every prompt its own id', () => {
    const ids = [...AUDIT_LOG_QUICK_ACTIONS, ...auditEventQuickActions('evt-1', event({ hasFailures: true }))].map(
      a => a.id,
    );
    expect(new Set(ids).size).toBe(ids.length);
  });
});
