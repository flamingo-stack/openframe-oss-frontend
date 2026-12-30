import { afterEach, describe, expect, it, vi } from 'vitest';
import { updateProductName } from './use-branding';

vi.mock('@/lib/session-ready', () => ({ waitForSessionReady: () => Promise.resolve() }));
vi.mock('@/lib/subscription-gate', () => ({ waitForSubscriptionGate: () => Promise.resolve() }));
vi.mock('@/lib/runtime-config', () => ({
  runtimeEnv: { tenantHostUrl: () => 'https://tenant.test', enableDevTicketObserver: () => false },
}));

const answer = (status: number, body: string, contentType: string) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(body, { status, headers: { 'Content-Type': contentType } })),
  );

afterEach(() => vi.unstubAllGlobals());

describe('what a product name that was not saved says', () => {
  it.each([
    ['a page that is not JSON', '<!doctype html><title>502</title>', 'text/html'],
    ['JSON without a reason', '{"code":"X"}', 'application/json'],
  ])('is what to do next, in plain words, when the answer is %s', async (_, body, contentType) => {
    answer(502, body, contentType);
    await expect(updateProductName('R&D "Help" <b>IT</b>')).rejects.toThrow(
      /^The name could not be saved\. Try again or use a different name\.$/,
    );
  });

  it("is the API's own reason when it gives one", async () => {
    answer(503, '{"message":"The service is being updated"}', 'application/json');
    await expect(updateProductName('Acme')).rejects.toThrow(/^The service is being updated$/);
    const refusal = { data: { updateBranding: { branding: null, userErrors: [{ message: 'The name is taken' }] } } };
    answer(200, JSON.stringify(refusal), 'application/json');
    await expect(updateProductName('Acme')).rejects.toThrow(/^The name is taken$/);
  });
});
