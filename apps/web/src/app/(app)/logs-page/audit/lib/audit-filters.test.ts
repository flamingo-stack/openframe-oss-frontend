/**
 * The audit list's URL state and what it amounts to for `auditEvents` / `auditEventFilters`.
 *
 * What matters:
 * - only the events that started a chain are listed (`topLevelOnly`) until a search or a filter other than Time asks
 *   for more; the funnels' counts never carry `topLevelOnly`
 * - a funnel opening asks for its own list only, under the list's filter of that moment
 * - a Time preset counts back from the anchor it is given (never from the clock), a custom range covers its days
 * - a custom range from a link is held to the days the picker offers (the last 92, today included); one with no day
 *   left in them reads as the default window
 * - every key of the list sits under the `audit` prefix in the URL, its pager's too
 */

import { endOfDay, startOfDay } from 'date-fns';
import { describe, expect, it } from 'vitest';
import { AuditActorType, AuditOutcome } from '@/generated/schema-enums';
import { NO_CUSTOMER } from '@/lib/customer-params';
import {
  AUDIT_PARAM_RESET,
  AUDIT_SEARCH_MAX_LENGTH,
  AUDIT_URL_KEYS,
  auditChips,
  auditFacetFilter,
  auditFacetVariables,
  auditListFilter,
  auditPickerBounds,
  type AuditSelections,
  auditSelectionsFrom,
  auditTimeBounds,
  auditTimeFrom,
  auditTimeLabel,
  auditTimeWindow,
  clampAuditSearch,
  hasAuditNarrowing,
  listsChainStartersOnly,
  NO_AUDIT_SELECTIONS,
  noCustomerLabel,
} from './audit-filters';

const ANCHOR = Date.parse('2026-12-08T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const WINDOW = auditTimeBounds('92d', undefined, ANCHOR);
const pick = (selection: Partial<AuditSelections>): AuditSelections => ({ ...NO_AUDIT_SELECTIONS, ...selection });

describe('which events the list shows', () => {
  it('lists only the events that started a chain while nothing but Time narrows it', () => {
    expect(listsChainStartersOnly(NO_AUDIT_SELECTIONS, '')).toBe(true);
    expect(listsChainStartersOnly(NO_AUDIT_SELECTIONS, '   ')).toBe(true);
    expect(auditListFilter(NO_AUDIT_SELECTIONS, WINDOW, '')).toEqual({ ...WINDOW, topLevelOnly: true });
    const lastDay = auditTimeBounds('24h', undefined, ANCHOR);
    expect(auditListFilter(NO_AUDIT_SELECTIONS, lastDay, '')).toEqual({ ...lastDay, topLevelOnly: true });
  });

  it('lists the child events too once there is a search', () => {
    expect(listsChainStartersOnly(NO_AUDIT_SELECTIONS, 'kai')).toBe(false);
    expect(auditListFilter(NO_AUDIT_SELECTIONS, WINDOW, 'kai')).toEqual(WINDOW);
  });

  it.each([
    ['Actor', { actor: [AuditActorType.MINGO] }],
    ['Action', { action: ['ticket.update'] }],
    ['Target', { target: ['DEVICE'] }],
    ['Customer', { customer: ['org-1'] }],
    ['Outcome', { outcome: [AuditOutcome.FAILURE] }],
  ])('lists the child events too once the %s filter has a tick', (_name, selection) => {
    expect(listsChainStartersOnly(pick(selection), '')).toBe(false);
    expect(auditListFilter(pick(selection), WINDOW, '').topLevelOnly).toBeUndefined();
  });

  it('sends each funnel with ticks (OR inside one, AND across them) and leaves the empty ones out', () => {
    const filter = auditListFilter(
      pick({ actor: [AuditActorType.USER, AuditActorType.MINGO], outcome: [AuditOutcome.REFUSED] }),
      WINDOW,
      '',
    );
    expect(filter).toEqual({
      ...WINDOW,
      actorTypes: [AuditActorType.USER, AuditActorType.MINGO],
      outcomes: [AuditOutcome.REFUSED],
    });
  });

  it("reads the tenant's own events (no customer) as withoutOrganization, beside the customers ticked", () => {
    expect(auditListFilter(pick({ customer: [NO_CUSTOMER] }), WINDOW, '')).toEqual({
      ...WINDOW,
      withoutOrganization: true,
    });
    expect(auditListFilter(pick({ customer: ['org-1', NO_CUSTOMER] }), WINDOW, '')).toEqual({
      ...WINDOW,
      organizationIds: ['org-1'],
      withoutOrganization: true,
    });
  });

  it('keeps only the actor types and outcomes this build knows from the URL', () => {
    const selections = auditSelectionsFrom({
      actor: ['MINGO', 'ROBOT'],
      action: ['ticket.update'],
      target: [],
      customer: [],
      outcome: ['FAILURE', 'maybe'],
    });
    expect(selections.actor).toEqual([AuditActorType.MINGO]);
    expect(selections.outcome).toEqual([AuditOutcome.FAILURE]);
    expect(selections.action).toEqual(['ticket.update']);
  });
});

describe('the funnels read on opening', () => {
  it('never counts under topLevelOnly: an action that only happens as a child event is offered', () => {
    const listFilter = auditListFilter(NO_AUDIT_SELECTIONS, WINDOW, '');
    expect(listFilter.topLevelOnly).toBe(true);
    expect(auditFacetFilter(listFilter)).toEqual(WINDOW);
  });

  it('asks for nothing while no funnel was opened: no request', () => {
    expect(auditFacetVariables(null)).toEqual({
      filter: null,
      search: null,
      list: false,
      actorTypes: false,
      actions: false,
      targetTypes: false,
      organizations: false,
      outcomes: false,
    });
  });

  it("asks for the opened funnel's list only, under the list's filter and search without topLevelOnly", () => {
    const filter = auditListFilter(pick({ outcome: [AuditOutcome.FAILURE] }), WINDOW, '');
    expect(auditFacetVariables({ lists: ['actions'], filter, search: '  kai ' })).toEqual({
      filter: { ...WINDOW, outcomes: [AuditOutcome.FAILURE] },
      search: 'kai',
      list: true,
      actorTypes: false,
      actions: true,
      targetTypes: false,
      organizations: false,
      outcomes: false,
    });
  });

  it('asks for every list a pass opened in the one request (the narrow layout opens them all)', () => {
    const filter = auditListFilter(NO_AUDIT_SELECTIONS, WINDOW, '');
    const variables = auditFacetVariables({
      lists: ['actorTypes', 'actions', 'targetTypes', 'organizations', 'outcomes'],
      filter,
      search: '',
    });
    expect(variables).toMatchObject({
      filter: WINDOW,
      search: null,
      list: true,
      actorTypes: true,
      actions: true,
      targetTypes: true,
      organizations: true,
      outcomes: true,
    });
  });
});

describe('the Time filter', () => {
  it.each([
    ['24h', 24 * HOUR],
    ['7d', 7 * 24 * HOUR],
    ['30d', 30 * 24 * HOUR],
    ['92d', 92 * 24 * HOUR],
  ] as const)('counts the %s preset back from the anchor it is given, with no upper bound', (time, span) => {
    const bounds = auditTimeBounds(time, undefined, ANCHOR);
    expect(Date.parse(bounds.occurredFrom)).toBe(ANCHOR - span);
    expect(bounds.occurredTo).toBeUndefined();
    // The same anchor gives the same window: the variables do not move between renders.
    expect(auditTimeBounds(time, undefined, ANCHOR)).toEqual(bounds);
  });

  it('covers the picked days of a custom range, inclusive, in local time', () => {
    const from = new Date(2026, 10, 2);
    const to = new Date(2026, 10, 5);
    const bounds = auditTimeBounds('custom', { from, to }, ANCHOR);
    expect(Date.parse(bounds.occurredFrom)).toBe(startOfDay(from).getTime());
    expect(Date.parse(bounds.occurredTo ?? '')).toBe(endOfDay(to).getTime());
  });

  it('reads a custom range with no day picked yet, and an unknown time, as the last 92 days', () => {
    expect(auditTimeBounds('custom', undefined, ANCHOR)).toEqual(WINDOW);
    expect(auditTimeFrom('forever')).toBe('92d');
  });

  it('offers no day before 92 days ago and none after today', () => {
    const { fromDate, toDate } = auditPickerBounds(ANCHOR);
    expect(fromDate.getTime()).toBe(startOfDay(new Date(ANCHOR - 92 * 24 * HOUR)).getTime());
    expect(toDate.getTime()).toBe(ANCHOR);
  });

  describe('a custom range from the URL (a link may carry any days)', () => {
    const { fromDate: firstDay } = auditPickerBounds(ANCHOR);
    const today = startOfDay(ANCHOR);
    const custom = (from: string, to: string) => auditTimeWindow({ time: 'custom', from, to }, ANCHOR);

    it("reads a start before the picker's first day as that day, and an end after today as today", () => {
      const window = custom('2026-01-01', '2026-12-31');
      expect(window).toEqual({ time: 'custom', customRange: { from: firstDay, to: today } });
      const bounds = auditTimeBounds(window.time, window.customRange, ANCHOR);
      expect(Date.parse(bounds.occurredFrom)).toBe(firstDay.getTime());
      expect(Date.parse(bounds.occurredTo ?? '')).toBe(endOfDay(today).getTime());
      expect(auditTimeLabel(window.time, window.customRange)).toBe(
        auditTimeLabel('custom', { from: firstDay, to: today }),
      );
    });

    it('keeps a range inside the window as it is, a single day too', () => {
      expect(custom('2026-11-02', '2026-11-05')).toEqual({
        time: 'custom',
        customRange: { from: new Date(2026, 10, 2), to: new Date(2026, 10, 5) },
      });
      expect(custom('2026-11-02', '')).toEqual({
        time: 'custom',
        customRange: { from: new Date(2026, 10, 2), to: undefined },
      });
      // The window's own edges: its first day and today.
      expect(firstDay).toEqual(new Date(2026, 8, 7));
      expect(custom('2026-09-07', '2026-12-08')).toEqual({
        time: 'custom',
        customRange: { from: firstDay, to: today },
      });
      expect(custom('2026-09-07', '')).toEqual({ time: 'custom', customRange: { from: firstDay, to: undefined } });
    });

    it.each([
      ['all of it older than 92 days', '2026-01-01', '2026-02-01'],
      ['one day older than 92 days', '2026-01-01', ''],
      ['all of it ahead of today', '2026-12-20', '2026-12-31'],
      ['its start after its end', '2026-12-05', '2026-12-01'],
    ])(
      'reads a range with no day left in the window (%s) as the default: no custom range, no chip',
      (_case, from, to) => {
        const window = custom(from, to);
        expect(window).toEqual({ time: '92d', customRange: undefined });
        expect(auditTimeBounds(window.time, window.customRange, ANCHOR)).toEqual(WINDOW);
        expect(auditChips(NO_AUDIT_SELECTIONS, window.time, window.customRange, (_column, value) => value)).toEqual([]);
      },
    );

    it.each([
      ['only an end', '', '2026-12-05'],
      ['a start that is no date, a readable end', '2026-02-30', '2026-12-05'],
      ['neither day a date', '2026-02-30', 'abc'],
      ['only a start that is no date', 'abc', ''],
    ])('reads a range with no readable start day (%s) as the default: no custom range, no chip', (_case, from, to) => {
      const window = custom(from, to);
      expect(window).toEqual({ time: '92d', customRange: undefined });
      expect(auditTimeBounds(window.time, window.customRange, ANCHOR)).toEqual(WINDOW);
      expect(auditTimeLabel(window.time, window.customRange)).toBe('Last 92 days');
      expect(auditChips(NO_AUDIT_SELECTIONS, window.time, window.customRange, (_column, value) => value)).toEqual([]);
      expect(hasAuditNarrowing(NO_AUDIT_SELECTIONS, '', window.time, window.customRange)).toBe(false);
    });

    it('leaves a custom range with no day picked yet, and a preset, as they are', () => {
      expect(custom('', '')).toEqual({ time: 'custom', customRange: undefined });
      expect(auditTimeWindow({ time: '7d', from: '', to: '' }, ANCHOR)).toEqual({ time: '7d', customRange: undefined });
      expect(auditTimeWindow({ time: 'forever', from: '', to: '' }, ANCHOR)).toEqual({
        time: '92d',
        customRange: undefined,
      });
    });
  });

  it('names a custom range by its days, and one day once', () => {
    const day = new Date(2026, 10, 2);
    expect(auditTimeLabel('7d', undefined)).toBe('Last 7 days');
    expect(auditTimeLabel('custom', undefined)).toBe('Last 92 days');
    expect(auditTimeLabel('custom', { from: day, to: day })).not.toContain('–');
    expect(auditTimeLabel('custom', { from: day, to: new Date(2026, 10, 5) })).toContain('–');
  });
});

describe('the chips and Clear All', () => {
  it('draws Time first, then each funnel with a tick, its values by name', () => {
    const labelOf = (_column: string, value: string) => (value === 'ticket.update' ? 'Ticket edited' : value);
    expect(
      auditChips(
        pick({ actor: [AuditActorType.USER, AuditActorType.MINGO], action: ['ticket.update'] }),
        '30d',
        undefined,
        labelOf,
      ),
    ).toEqual([
      { value: 'time', label: 'Time: Last 30 days' },
      { value: 'actor', label: 'Actor: User, Mingo' },
      { value: 'action', label: 'Action: Ticket edited' },
    ]);
  });

  it('draws no Time chip at the default window, nor for a custom range with no day picked yet', () => {
    const labelOf = (_column: string, value: string) => value;
    expect(auditChips(NO_AUDIT_SELECTIONS, '92d', undefined, labelOf)).toEqual([]);
    expect(auditChips(NO_AUDIT_SELECTIONS, 'custom', undefined, labelOf)).toEqual([]);
    expect(auditChips(pick({ outcome: [AuditOutcome.FAILURE] }), '92d', undefined, labelOf)).toEqual([
      { value: 'outcome', label: 'Outcome: Failure' },
    ]);
    const day = new Date(2026, 10, 2);
    expect(auditChips(NO_AUDIT_SELECTIONS, 'custom', { from: day, to: day }, labelOf)).toEqual([
      { value: 'time', label: `Time: ${auditTimeLabel('custom', { from: day, to: day })}` },
    ]);
  });

  it('calls a time other than the default, a tick or a search a narrowing (an empty answer is a miss)', () => {
    const day = new Date(2026, 10, 2);
    expect(hasAuditNarrowing(NO_AUDIT_SELECTIONS, '', '92d', undefined)).toBe(false);
    expect(hasAuditNarrowing(NO_AUDIT_SELECTIONS, '', 'custom', undefined)).toBe(false);
    expect(hasAuditNarrowing(NO_AUDIT_SELECTIONS, '', 'custom', { from: day, to: undefined })).toBe(true);
    expect(hasAuditNarrowing(NO_AUDIT_SELECTIONS, '', '7d', undefined)).toBe(true);
    expect(hasAuditNarrowing(NO_AUDIT_SELECTIONS, 'kai', '92d', undefined)).toBe(true);
    expect(hasAuditNarrowing(pick({ target: ['DEVICE'] }), '', '92d', undefined)).toBe(true);
  });

  it('puts every param back at its default in one write', () => {
    expect(AUDIT_PARAM_RESET).toEqual({
      search: '',
      actor: [],
      action: [],
      target: [],
      customer: [],
      outcome: [],
      time: '92d',
      from: '',
      to: '',
    });
  });

  it("names the tenant's own events after the tenant", () => {
    expect(noCustomerLabel('Acme MSP')).toBe('Acme MSP (no customer)');
    expect(noCustomerLabel('  ')).toBe('No customer');
  });

  it('cuts the search at what the backend accepts', () => {
    expect(clampAuditSearch('a'.repeat(AUDIT_SEARCH_MAX_LENGTH + 5))).toHaveLength(200);
    expect(clampAuditSearch('kai')).toBe('kai');
  });
});

describe('the URL', () => {
  it("keeps every key of the list under the audit prefix, its pager's too", () => {
    expect([...AUDIT_URL_KEYS].sort()).toEqual(
      [
        'auditSearch',
        'auditActor',
        'auditAction',
        'auditTarget',
        'auditCustomer',
        'auditOutcome',
        'auditTime',
        'auditFrom',
        'auditTo',
        'auditCursor',
        'auditPage',
        'auditDir',
      ].sort(),
    );
  });
});
