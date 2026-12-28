import { describe, expect, it } from 'vitest';
import { AuditOutcome } from '@/generated/schema-enums';
import {
  AUDIT_CHAIN_MAX_DEPTH,
  type AuditAncestorRead,
  type AuditChainRow,
  auditChainBlockCaption,
  auditChainBlockRows,
  auditChainCaption,
  auditChainInSession,
  auditChainIsCut,
  auditChainLeftToSessions,
  auditChainLevelKind,
  auditChainOutcomeCounts,
  auditChainPath,
  auditChainPathChild,
  auditChainRowsLeft,
  auditChainTabOutcomes,
  auditChainTabs,
  auditChainSharedAction,
  auditChainTargetColumn,
  auditSessionCaption,
  auditSessionOutcomeCounts,
  auditSessionTabHoldsStart,
  auditStartedSession,
  nextAuditAncestorId,
  nextAuditAncestorRead,
} from './audit-chain';

const row = (eventId: string, fields: Partial<AuditChainRow> = {}): AuditChainRow => ({
  eventId,
  occurredAt: '2026-10-29T09:32:41Z',
  action: 'script.run',
  actionLabel: eventId,
  outcome: AuditOutcome.SUCCESS,
  reason: null,
  actor: { primary: 'Kai Novak', secondary: null },
  parentEventId: null,
  rootEventId: null,
  childCount: 0,
  targetType: null,
  targetTypeLabel: null,
  targetId: null,
  target: null,
  ...fields,
});

describe('the path from the root to the open event', () => {
  // Prototype tab 2: message → approval requested → approval granted → script run → 11 results on devices.
  const message = row('message', { childCount: 1 });
  const requested = row('requested', { parentEventId: 'message', childCount: 1 });
  const granted = row('granted', { parentEventId: 'requested', childCount: 1 });
  const run = row('run', { parentEventId: 'granted', childCount: 11 });
  const result = row('result-7', { parentEventId: 'run', targetType: 'DEVICE', targetTypeLabel: 'Device' });

  it('is the open event alone when it started the chain', () => {
    expect(nextAuditAncestorId(message, [])).toBeNull();
    expect(auditChainPath(message, [])).toEqual([message]);
    expect(auditChainIsCut([message])).toBe(false);
  });

  it('reads the ancestors one parent at a time, then runs root first', () => {
    expect(nextAuditAncestorId(result, [])).toBe('run');
    expect(nextAuditAncestorId(run, [run])).toBe('granted');
    expect(nextAuditAncestorId(message, [run, granted, requested, message])).toBeNull();
    const path = auditChainPath(result, [run, granted, requested, message]);
    expect(path.map(step => step.eventId)).toEqual(['message', 'requested', 'granted', 'run', 'result-7']);
    expect(auditChainIsCut(path)).toBe(false);
  });

  it('expands every level on the path: each step’s child on the path is the next step', () => {
    const path = auditChainPath(result, [run, granted, requested, message]);
    expect(auditChainPathChild(path, 'message')).toBe(requested);
    expect(auditChainPathChild(path, 'run')).toBe(result);
    expect(auditChainPathChild(path, 'result-7')).toBeNull();
    expect(auditChainPathChild(path, 'not-on-path')).toBeNull();
  });

  it('stops at a parent it already read (a broken link) and at the depth limit', () => {
    const loop = row('a', { parentEventId: 'b' });
    expect(nextAuditAncestorId(loop, [row('b', { parentEventId: 'a' }), loop])).toBeNull();
    const deep = Array.from({ length: AUDIT_CHAIN_MAX_DEPTH }, (_, index) => row(`p${index}`, { parentEventId: 'x' }));
    expect(nextAuditAncestorId(row('open', { parentEventId: 'p0' }), deep)).toBeNull();
  });

  it('is cut when its top event still has a parent that could not be read', () => {
    expect(auditChainIsCut(auditChainPath(result, [run]))).toBe(true);
  });
});

describe('the levels', () => {
  it('draws no children, one row that nests down, or a block for two or more', () => {
    expect(auditChainLevelKind(0)).toBe('none');
    expect(auditChainLevelKind(1)).toBe('row');
    expect(auditChainLevelKind(2)).toBe('block');
    expect(auditChainLevelKind(11)).toBe('block');
  });

  // A Mingo message whose 2nd of 3 tool calls started events, and the open event is one of them.
  const message = row('message', { childCount: 3 });
  const calls = ['call-1', 'call-2', 'call-3'].map(id => row(id, { parentEventId: 'message', childCount: 2 }));
  const open = row('call-2-child', { parentEventId: 'call-2' });
  const path = auditChainPath(open, [calls[1], message]);

  it('opening a child of the 2nd of 3 tool calls: the block holds that call, expanded, unpinned once loaded', () => {
    expect(auditChainLevelKind(message.childCount)).toBe('block');
    const pathRow = auditChainPathChild(path, 'message');
    expect(pathRow?.eventId).toBe('call-2');
    expect(auditChainBlockRows(calls, pathRow)).toEqual([
      { row: calls[0], pinned: false },
      { row: calls[1], pinned: false },
      { row: calls[2], pinned: false },
    ]);
    expect(auditChainPathChild(path, 'call-2')).toBe(open);
  });

  it('pins the path’s row after the loaded page while the page does not hold it', () => {
    const pathRow = row('call-9', { parentEventId: 'message' });
    expect(auditChainBlockRows(calls.slice(0, 2), pathRow)).toEqual([
      { row: calls[0], pinned: false },
      { row: calls[1], pinned: false },
      { row: pathRow, pinned: true },
    ]);
    expect(auditChainBlockRows(calls, null).every(entry => !entry.pinned)).toBe(true);
  });
});

describe('a block', () => {
  it('names its first column after its rows, or "Target" when they differ', () => {
    const device = (id: string) => row(id, { targetType: 'DEVICE', targetTypeLabel: 'Device' });
    expect(auditChainTargetColumn([device('a'), device('b')])).toBe('Device');
    expect(auditChainTargetColumn([device('a'), row('b', { targetType: 'TAG', targetTypeLabel: 'Tag' })])).toBe(
      'Target',
    );
    expect(auditChainTargetColumn([row('a'), row('b')])).toBe('Target');
    expect(auditChainTargetColumn([row('a', { targetType: 'KB_ARTICLE' })])).toBe('KB_ARTICLE');
  });

  it('counts its tabs from the facet, an outcome it leaves out at 0', () => {
    const counts = auditChainOutcomeCounts(11, [
      { value: AuditOutcome.SUCCESS, count: 10 },
      { value: AuditOutcome.FAILURE, count: 1 },
    ]);
    expect(counts).toEqual({ ALL: 11, SUCCESS: 10, FAILURE: 1, REFUSED: 0 });
    expect(auditChainTabs(counts).map(tab => tab.label)).toEqual([
      'All · 11',
      'Success · 10',
      'Failure · 1',
      'Refused · 0',
    ]);
  });

  it('sends no outcome for All and the one outcome of a tab', () => {
    expect(auditChainTabOutcomes('ALL')).toBeNull();
    expect(auditChainTabOutcomes(AuditOutcome.FAILURE)).toEqual([AuditOutcome.FAILURE]);
  });

  it('says how many rows of the tab are left and what is shown', () => {
    const counts = { ALL: 11, SUCCESS: 10, FAILURE: 1, REFUSED: 0 };
    expect(auditChainRowsLeft(counts, 'ALL', 5)).toBe(6);
    expect(auditChainRowsLeft(counts, AuditOutcome.FAILURE, 1)).toBe(0);
    expect(auditChainRowsLeft(counts, AuditOutcome.REFUSED, 0)).toBe(0);
    expect(auditChainBlockCaption(11, 5)).toBe('11 child events · 5 shown');
  });

  it('counts the chain from its root', () => {
    expect(auditChainCaption(14)).toBe('15 events · open from the event that started it');
    expect(auditChainCaption(0)).toBe('1 event · open from the event that started it');
  });
});

describe('reading the ancestors', () => {
  // Prototype tab 2 again, opened on a result: every event below the message carries the message as its root.
  const chain = { rootEventId: 'message' };
  const message = row('message', { childCount: 1 });
  const requested = row('requested', { ...chain, parentEventId: 'message', childCount: 1 });
  const granted = row('granted', { ...chain, parentEventId: 'requested', childCount: 1 });
  const run = row('run', { ...chain, parentEventId: 'granted', childCount: 11 });
  const result = row('result-7', { ...chain, parentEventId: 'run' });
  const byId = new Map([message, requested, granted, run].map(event => [event.eventId, event]));

  /** The reads a walk from `open` makes, as the chain does them: each answered from `byId`. */
  function walk(open: AuditChainRow): AuditAncestorRead[] {
    const reads: AuditAncestorRead[] = [];
    const ancestors: AuditChainRow[] = [];
    for (;;) {
      const next = nextAuditAncestorRead(open, ancestors);
      reads.push(next);
      if (next.kind !== 'member' && next.kind !== 'root') return reads;
      const found = byId.get(next.id);
      if (!found) return reads;
      ancestors.push(found);
    }
  }

  it('finds every ancestor below the root among the chain, and reads only the root by auditEvent', () => {
    expect(walk(result)).toEqual([
      { kind: 'member', id: 'run', rootEventId: 'message' },
      { kind: 'member', id: 'granted', rootEventId: 'message' },
      { kind: 'member', id: 'requested', rootEventId: 'message' },
      { kind: 'root', id: 'message' },
      { kind: 'done' },
    ]);
    // `auditEvent` (a view event each): the open event's own read, then the root's. No middle ancestor's.
    const auditEventReads = walk(result).filter(read => read.kind === 'root');
    expect(auditEventReads).toEqual([{ kind: 'root', id: 'message' }]);
  });

  it('reads the root straight away for its child, and nothing for the root itself', () => {
    expect(walk(requested)).toEqual([{ kind: 'root', id: 'message' }, { kind: 'done' }]);
    expect(walk(message)).toEqual([{ kind: 'done' }]);
  });

  it('stops at a parent with no root to search under', () => {
    const orphan = row('orphan', { parentEventId: 'somewhere' });
    expect(nextAuditAncestorRead(orphan, [])).toEqual({ kind: 'unreachable' });
  });

  it('stops at a parent it already read', () => {
    const looped = row('looped', { ...chain, parentEventId: 'run' });
    const runBack = row('run', { ...chain, parentEventId: 'looped' });
    expect(nextAuditAncestorRead(looped, [runBack])).toEqual({ kind: 'done' });
  });
});

describe('auditChainSharedAction', () => {
  it('names the action every row of a block shares', () => {
    expect(
      auditChainSharedAction([row('a', { actionLabel: 'Script run' }), row('b', { actionLabel: 'Script run' })]),
    ).toBe('Script run');
  });

  it('is null when the rows differ, so each row names its own action', () => {
    expect(
      auditChainSharedAction([
        row('a', { actionLabel: 'Tool agent install sent' }),
        row('b', { actionLabel: 'Device tags added' }),
      ]),
    ).toBeNull();
    expect(auditChainSharedAction([])).toBeNull();
  });
});

describe("a remote session's events, in the session's own list", () => {
  const requested = row('requested', { action: 'remote_access.request', childCount: 1 });
  const approved = row('approved', { action: 'remote_access.request.approve', parentEventId: 'requested' });
  const started = row('started', { action: 'remote_session.start', targetId: 'session-1', parentEventId: 'approved' });
  const refused = row('refused', { action: 'remote_session.foreign_agent.refuse', parentEventId: 'started' });
  const ended = row('ended', { action: 'remote_session.end', targetId: 'session-1', parentEventId: 'refused' });

  it('names the session of its start only', () => {
    expect(auditStartedSession(started)).toBe('session-1');
    expect(auditStartedSession(ended)).toBeNull();
    // A start with no target kept has no session to list: its chain is drawn as any other.
    expect(auditStartedSession({ action: 'remote_session.start', targetId: ' ' })).toBeNull();
  });

  it('ends the chain at the start, wherever the open event is', () => {
    for (const path of [[requested], [requested, approved, started]]) {
      expect(auditChainInSession(path, requested)).toBe(false);
      expect(auditChainInSession(path, approved)).toBe(false);
      expect(auditChainInSession(path, started)).toBe(true);
    }
    const path = [requested, approved, started, refused, ended];
    expect(path.map(step => auditChainInSession(path, step))).toEqual([false, false, true, true, true]);
  });

  it('leaves to the session every event of it but the start and the path under the start', () => {
    // The start, two inside, the refusal and the end.
    expect(auditChainLeftToSessions(5, 1, [requested, approved, started])).toBe(4);
    expect(auditChainLeftToSessions(5, 1, [requested, approved])).toBe(4);
    expect(auditChainLeftToSessions(5, 1, [requested, approved, started, refused, ended])).toBe(2);
    // The start is the chain's root, outside its own count.
    expect(auditChainLeftToSessions(2, 0, [{ ...started, parentEventId: null }, ended])).toBe(1);
    expect(auditChainLeftToSessions(0, 1, [requested, approved, started])).toBe(0);
  });

  it('counts the session without its start, in All and in the tab of its outcome', () => {
    const counts = auditChainOutcomeCounts(4, [
      { value: 'SUCCESS', count: 3 },
      { value: 'REFUSED', count: 1 },
    ]);
    expect(auditSessionOutcomeCounts(counts, 'SUCCESS')).toEqual({ ALL: 3, SUCCESS: 2, FAILURE: 0, REFUSED: 1 });
    expect(auditSessionOutcomeCounts(counts, 'FAILURE')).toEqual({ ALL: 3, SUCCESS: 3, FAILURE: 0, REFUSED: 1 });
    expect(auditSessionTabHoldsStart('ALL', 'SUCCESS')).toBe(true);
    expect(auditSessionTabHoldsStart(AuditOutcome.SUCCESS, 'SUCCESS')).toBe(true);
    expect(auditSessionTabHoldsStart(AuditOutcome.REFUSED, 'SUCCESS')).toBe(false);
  });

  it('captions the list', () => {
    expect(auditSessionCaption(3)).toBe('3 events · what belongs to this session');
    expect(auditSessionCaption(1)).toBe('1 event · what belongs to this session');
  });
});
