import { onlineManager } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/lib/api-client';
import { getQueryClient } from '@/lib/query-client';
import {
  APPROVAL_APPROVERS_QUERY,
  APPROVAL_NEEDED_TEXT,
  approvalApproversQueryKeys,
  approvalNeededFrom,
  approvalNeededText,
} from './approval-approvers';

const ann = { firstName: 'Ann', lastName: 'Lee' };
const bo = { firstName: 'Bo', lastName: 'Chen' };
const cy = { firstName: 'Cy', lastName: 'Diaz' };
const di = { firstName: 'Di', lastName: 'Fox' };
const nameless = { firstName: null, lastName: ' ' };

describe('approvalNeededFrom', () => {
  it.each([
    ['one person', [ann], 'Approval needed from Ann Lee'],
    ['two', [ann, bo], 'Approval needed from Ann Lee or Bo Chen'],
    ['three', [ann, bo, cy], 'Approval needed from Ann Lee, Bo Chen, or Cy Diaz'],
    ['one more than fits', [ann, bo, cy, di], 'Approval needed from Ann Lee, Bo Chen, Cy Diaz, or 1 other'],
    ['many', [ann, bo, cy, di, di, di, di], 'Approval needed from Ann Lee, Bo Chen, Cy Diaz, or 4 others'],
    ['half a name', [{ firstName: 'Ann', lastName: null }], 'Approval needed from Ann'],
    ['a person with no name among others', [nameless, ann], 'Approval needed from Ann Lee or 1 other'],
    ['nobody with a name', [nameless, nameless], APPROVAL_NEEDED_TEXT],
    ['nobody', [], APPROVAL_NEEDED_TEXT],
  ])('names %s', (_case, approvers, text) => {
    expect(approvalNeededFrom(approvers)).toBe(text);
  });
});

describe('approvalNeededText', () => {
  const refusal = () => Object.assign(new Error('Access denied'), { approvalRequestId: 'request-1' });
  const post = vi.spyOn(apiClient, 'post');
  const answer = (approvalRequestApprovers: unknown) =>
    post.mockResolvedValue({ ok: true, status: 200, data: { data: { approvalRequestApprovers } } });

  beforeEach(() => {
    vi.useFakeTimers();
    post.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    onlineManager.setOnline(true);
    getQueryClient().clear();
  });

  it('asks for the people who can approve the refused request, by name only', async () => {
    answer([ann, bo]);
    await expect(approvalNeededText(refusal())).resolves.toBe('Approval needed from Ann Lee or Bo Chen');
    expect(post).toHaveBeenCalledExactlyOnceWith('/chat/graphql', {
      query: APPROVAL_APPROVERS_QUERY,
      variables: { approvalRequestId: 'request-1' },
    });
    expect(APPROVAL_APPROVERS_QUERY).not.toMatch(/email|image|\bid\b/);
  });

  it.each([
    ['an empty list', () => answer([])],
    ['a chat the person cannot read (null)', () => answer(null)],
    ['a failed read', () => post.mockResolvedValue({ ok: false, status: 502, error: 'Bad gateway' })],
    [
      'a backend without the query',
      () => post.mockResolvedValue({ ok: true, status: 200, data: { errors: [{ message: 'Unknown field' }] } }),
    ],
    ['a dropped connection', () => post.mockRejectedValue(new TypeError('Failed to fetch'))],
  ])('names nobody after %s, and asks once', async (_case, arrange) => {
    arrange();
    await expect(approvalNeededText(refusal())).resolves.toBe(APPROVAL_NEEDED_TEXT);
    expect(post).toHaveBeenCalledOnce();
  });

  it('names nobody after three seconds with no answer, and not when the answer comes later', async () => {
    let answerLate: (response: unknown) => void = () => undefined;
    post.mockReturnValue(new Promise(resolve => (answerLate = resolve as typeof answerLate)));
    const said = vi.fn();
    void approvalNeededText(refusal()).then(said);
    await vi.advanceTimersByTimeAsync(2_900);
    expect(said).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(said).toHaveBeenCalledExactlyOnceWith(APPROVAL_NEEDED_TEXT);

    answerLate({ ok: true, status: 200, data: { data: { approvalRequestApprovers: [ann] } } });
    await vi.advanceTimersByTimeAsync(0);
    expect(getQueryClient().getQueryData(approvalApproversQueryKeys.byRequest('request-1'))).toBeUndefined();
  });

  it('does not wait for the connection to come back', async () => {
    onlineManager.setOnline(false);
    post.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(approvalNeededText(refusal())).resolves.toBe(APPROVAL_NEEDED_TEXT);
    expect(post).toHaveBeenCalledOnce();
  });

  it('asks nothing for an error that names no request', async () => {
    await expect(approvalNeededText(new Error('Access denied'))).resolves.toBe(APPROVAL_NEEDED_TEXT);
    await expect(approvalNeededText(undefined)).resolves.toBe(APPROVAL_NEEDED_TEXT);
    expect(post).not.toHaveBeenCalled();
  });
});
