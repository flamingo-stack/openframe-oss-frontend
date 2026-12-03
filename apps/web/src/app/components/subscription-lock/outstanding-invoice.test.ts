import { describe, expect, it, vi } from 'vitest';

// The predicates are plain functions; the module's fragment only needs `graphql` not to throw.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<object>()),
  graphql: () => ({}),
}));
import { isOutstandingInvoice } from '@/app/(app)/settings/billing-usage/components/shared/invoice-row';
import { InvoiceStatus } from '@/generated/schema-enums';
import type { Instant } from '@/lib/graphql-scalars';
import { isOverdue } from './outstanding-invoice-row';

describe('isOutstandingInvoice', () => {
  it('offers an uncollectible invoice with money on it: a failed auto-charge ends there', () => {
    expect(isOutstandingInvoice({ status: InvoiceStatus.UNCOLLECTIBLE, amountDue: 82 })).toBe(true);
  });

  it('skips a $0 uncollectible invoice left by a cancelled subscription', () => {
    expect(isOutstandingInvoice({ status: InvoiceStatus.UNCOLLECTIBLE, amountDue: 0 })).toBe(false);
  });

  it('keeps open and unreconciled invoices, skips settled and unpayable ones', () => {
    expect(isOutstandingInvoice({ status: InvoiceStatus.OPEN, amountDue: 10 })).toBe(true);
    expect(isOutstandingInvoice({ status: null, amountDue: 10 })).toBe(true);
    expect(isOutstandingInvoice({ status: InvoiceStatus.PAID, amountDue: 10 })).toBe(false);
    expect(isOutstandingInvoice({ status: InvoiceStatus.VOID, amountDue: 10 })).toBe(false);
    expect(isOutstandingInvoice({ status: InvoiceStatus.DRAFT, amountDue: 10 })).toBe(false);
  });
});

describe('isOverdue', () => {
  it('marks an uncollectible invoice overdue though auto-charge left it without a due date', () => {
    expect(isOverdue({ status: InvoiceStatus.UNCOLLECTIBLE, dueDate: null })).toBe(true);
  });

  it('leaves an open auto-charge invoice without a due date as merely unpaid', () => {
    expect(isOverdue({ status: InvoiceStatus.OPEN, dueDate: null })).toBe(false);
  });

  it('reads the due date of an emailed invoice', () => {
    expect(isOverdue({ status: InvoiceStatus.OPEN, dueDate: '2000-01-01T00:00:00Z' as Instant })).toBe(true);
    expect(isOverdue({ status: InvoiceStatus.OPEN, dueDate: '2999-01-01T00:00:00Z' as Instant })).toBe(false);
  });
});
