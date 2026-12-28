import { afterEach, describe, expect, it, vi } from 'vitest';
import { deleteWithAuth, uploadWithAuth } from './upload-with-auth';

vi.mock('./runtime-config', () => ({
  runtimeEnv: { tenantHostUrl: () => 'https://acme.openframe.ai', enableDevTicketObserver: () => false },
}));

const FILE = new File(['x'], 'icon.png', { type: 'image/png' });
const answer = (status: number, body: string) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(body, { status })),
  );

afterEach(() => vi.unstubAllGlobals());

describe("what a refused upload says (a brand icon, the AI assistant's avatar, a user's photo)", () => {
  it("is the backend's own message, not its JSON", async () => {
    answer(400, '{"code":"BAD_REQUEST","message":"The icon must be square"}');
    await expect(uploadWithAuth('/api/branding/app-icon', FILE)).rejects.toThrow(/^The icon must be square$/);
    await expect(uploadWithAuth('/client-agent-settings/v1/image', FILE)).rejects.toThrow(/^The icon must be square$/);
    await expect(deleteWithAuth('/api/branding/app-icon')).rejects.toThrow(/^The icon must be square$/);
  });

  it.each([
    ['a page that is not JSON', '<!doctype html><html><head><title>502</title></head></html>'],
    ['an empty body', ''],
    ['JSON without a message', '{"code":"X"}'],
    ['JSON that is not an object', 'null'],
  ])('is a short reason with the status, never the body, for %s', async (_, body) => {
    answer(502, body);
    await expect(uploadWithAuth('/api/branding/app-icon', FILE)).rejects.toThrow(
      /^The server answered with error 502, so the file was not uploaded$/,
    );
    await expect(deleteWithAuth('/api/branding/app-icon')).rejects.toThrow(
      /^The server answered with error 502, so the file was not deleted$/,
    );
  });

  it('is nothing when the upload works', async () => {
    answer(200, '{"imageUrl":"/images/branding/1"}');
    await expect(uploadWithAuth('/api/branding/app-icon', FILE)).resolves.toBe('/images/branding/1');
  });
});
